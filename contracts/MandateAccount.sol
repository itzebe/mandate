// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

interface IERC20 {
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function approve(address spender, uint256 amount) external returns (bool);
    function balanceOf(address who) external view returns (uint256);
}

interface ISlipstreamRouter {
    struct ExactInputSingleParams {
        address tokenIn;
        address tokenOut;
        int24 tickSpacing;
        address recipient;
        uint256 deadline;
        uint256 amountIn;
        uint256 amountOutMinimum;
        uint160 sqrtPriceLimitX96;
    }

    function exactInputSingle(ExactInputSingleParams calldata params) external payable returns (uint256 amountOut);
}

/// @title MandateAccount
/// @notice Holds USDC + tokenized stocks and forwards a swap only if the owner's
///         onchain mandate allows it. The agent can trade inside the mandate and
///         cannot trade outside it; violations revert.
contract MandateAccount {
    struct Mandate {
        uint64 expiry; // unix ts; 0 = no expiry
        uint96 perTxCap; // USDC (6dp) max notional per trade
        uint96 dailyCap; // USDC (6dp) max notional per rolling 24h
        uint96 portfolioCap; // aggregate USDC notional ceiling; also the base for weight math
        uint16 maxWeightBps; // per-asset weight vs portfolioCap (bps); 0 = off
        bool revoked;
    }

    error Unauthorized();
    error MandateExpired();
    error MandateRevoked();
    error TokenNotAllowed();
    error PerTxCapExceeded(uint256 amount, uint256 cap);
    error DailyCapExceeded(uint256 spent, uint256 amount, uint256 cap);
    error WeightCapExceeded(uint256 resulting, uint256 cap);
    error PortfolioCapExceeded(uint256 resulting, uint256 cap);
    error InvalidMandate();
    error ZeroAmount();
    error SwapFailed();
    error Reentrancy();
    error TransferFailed();
    error NotContract();

    address public immutable owner;
    address public agent;
    address public immutable usdc;
    address public immutable router;

    Mandate public mandate;
    mapping(address => bool) public allowedToken;
    mapping(address => int24) public tickSpacing; // per-token Slipstream pool spacing
    address[] private _allowed;
    mapping(address => uint256) public positionNotional; // USDC notional per token
    uint256 public totalNotional; // aggregate USDC notional across positions

    uint256 public dailySpent;
    uint256 public dayStart;
    bool private _locked;

    event MandateUpdated(bytes32 digest, uint64 expiry, uint96 perTxCap, uint96 dailyCap, uint96 portfolioCap, uint16 maxWeightBps);
    event AgentSet(address indexed agent);
    event TradeExecuted(address indexed token, uint256 usdcIn, uint256 tokenOut, uint256 dailySpentAfter);
    event Revoked();
    event Withdrawn(address indexed token, uint256 amount);

    modifier onlyOwner() {
        if (msg.sender != owner) revert Unauthorized();
        _;
    }
    modifier onlyAgent() {
        if (msg.sender != agent) revert Unauthorized();
        _;
    }
    modifier nonReentrant() {
        if (_locked) revert Reentrancy();
        _locked = true;
        _;
        _locked = false;
    }

    constructor(
        address _usdc,
        address _router,
        address _agent,
        Mandate memory m,
        address[] memory tokens,
        int24[] memory spacings
    ) {
        if (_usdc.code.length == 0 || _router.code.length == 0) revert NotContract();
        owner = msg.sender;
        usdc = _usdc;
        router = _router;
        agent = _agent;
        dayStart = block.timestamp;
        _setMandate(m, tokens, spacings);
    }

    // ---- owner controls -------------------------------------------------

    function setMandate(Mandate calldata m, address[] calldata tokens, int24[] calldata spacings) external onlyOwner {
        _setMandate(m, tokens, spacings);
    }

    function setAgent(address a) external onlyOwner {
        if (a == address(0)) revert InvalidMandate();
        agent = a;
        emit AgentSet(a);
    }

    function revoke() external onlyOwner {
        mandate.revoked = true;
        emit Revoked();
        emit MandateUpdated(mandateDigest(), mandate.expiry, mandate.perTxCap, mandate.dailyCap, mandate.portfolioCap, mandate.maxWeightBps);
    }

    function withdraw(address token, uint256 amount) external onlyOwner nonReentrant {
        uint256 bal = IERC20(token).balanceOf(address(this));
        if (bal > 0 && positionNotional[token] > 0 && amount <= bal) {
            uint256 reduce = (positionNotional[token] * amount) / bal;
            positionNotional[token] -= reduce;
            totalNotional = totalNotional >= reduce ? totalNotional - reduce : 0;
        }
        if (!_transfer(token, owner, amount)) revert TransferFailed();
        emit Withdrawn(token, amount);
    }

    // ---- agent action ---------------------------------------------------

    function executeStockBuy(
        address token,
        uint256 usdcIn,
        uint256 minOut,
        uint256 deadline
    ) external onlyAgent nonReentrant returns (uint256 tokenOut) {
        // checks + reserve state BEFORE the external call (CEI); a failed swap reverts all of it
        _enforceAndReserve(token, usdcIn);

        if (!IERC20(usdc).approve(router, usdcIn)) revert SwapFailed();
        tokenOut = ISlipstreamRouter(router).exactInputSingle(
            ISlipstreamRouter.ExactInputSingleParams({
                tokenIn: usdc,
                tokenOut: token,
                tickSpacing: tickSpacing[token],
                recipient: address(this),
                deadline: deadline,
                amountIn: usdcIn,
                amountOutMinimum: minOut,
                sqrtPriceLimitX96: 0
            })
        );
        // reset approval to zero so the router can never pull later
        if (!IERC20(usdc).approve(router, 0)) revert SwapFailed();
        if (tokenOut < minOut) revert SwapFailed();

        emit TradeExecuted(token, usdcIn, tokenOut, dailySpent);
    }

    // ---- views ----------------------------------------------------------

    function allowedTokens() external view returns (address[] memory) {
        return _allowed;
    }

    /// @notice Preflight for UIs/agents. Mirrors executeStockBuy's checks without state change.
    function checkBuy(address token, uint256 usdcIn) public view returns (bool ok, string memory reason) {
        if (mandate.revoked) return (false, "REVOKED");
        if (mandate.expiry != 0 && block.timestamp > mandate.expiry) return (false, "EXPIRED");
        if (!allowedToken[token]) return (false, "TOKEN_NOT_ALLOWED");
        if (usdcIn == 0) return (false, "ZERO");
        if (mandate.perTxCap != 0 && usdcIn > mandate.perTxCap) return (false, "PER_TX_CAP");
        uint256 spent = _effectiveSpent();
        if (mandate.dailyCap != 0 && spent + usdcIn > mandate.dailyCap) return (false, "DAILY_CAP");
        if (mandate.portfolioCap != 0 && totalNotional + usdcIn > mandate.portfolioCap) return (false, "PORTFOLIO_CAP");
        if (mandate.maxWeightBps != 0 && mandate.portfolioCap != 0) {
            uint256 cap = (uint256(mandate.portfolioCap) * mandate.maxWeightBps) / 10000;
            if (positionNotional[token] + usdcIn > cap) return (false, "WEIGHT_CAP");
        }
        return (true, "OK");
    }

    function mandateDigest() public view returns (bytes32) {
        Mandate memory m = mandate;
        return keccak256(abi.encode(m.expiry, m.perTxCap, m.dailyCap, m.portfolioCap, m.maxWeightBps, m.revoked, agent, owner));
    }

    function effectiveDailySpent() external view returns (uint256) {
        return _effectiveSpent();
    }

    // ---- internals ------------------------------------------------------

    function _effectiveSpent() internal view returns (uint256) {
        if (block.timestamp >= dayStart + 1 days) return 0;
        return dailySpent;
    }

    function _enforceAndReserve(address token, uint256 usdcIn) internal {
        if (mandate.revoked) revert MandateRevoked();
        if (mandate.expiry != 0 && block.timestamp > mandate.expiry) revert MandateExpired();
        if (!allowedToken[token]) revert TokenNotAllowed();
        if (usdcIn == 0) revert ZeroAmount();
        if (mandate.perTxCap != 0 && usdcIn > mandate.perTxCap) revert PerTxCapExceeded(usdcIn, mandate.perTxCap);

        if (block.timestamp >= dayStart + 1 days) {
            dailySpent = 0;
            dayStart = block.timestamp;
        }
        if (mandate.dailyCap != 0 && dailySpent + usdcIn > mandate.dailyCap) {
            revert DailyCapExceeded(dailySpent, usdcIn, mandate.dailyCap);
        }
        if (mandate.portfolioCap != 0 && totalNotional + usdcIn > mandate.portfolioCap) {
            revert PortfolioCapExceeded(totalNotional + usdcIn, mandate.portfolioCap);
        }
        if (mandate.maxWeightBps != 0 && mandate.portfolioCap != 0) {
            uint256 cap = (uint256(mandate.portfolioCap) * mandate.maxWeightBps) / 10000;
            uint256 resulting = positionNotional[token] + usdcIn;
            if (resulting > cap) revert WeightCapExceeded(resulting, cap);
        }
        dailySpent += usdcIn;
        positionNotional[token] += usdcIn;
        totalNotional += usdcIn;
    }

    function _setMandate(Mandate memory m, address[] memory tokens, int24[] memory spacings) internal {
        if (m.perTxCap == 0 || m.dailyCap == 0) revert InvalidMandate();
        if (m.perTxCap > m.dailyCap) revert InvalidMandate();
        if (m.maxWeightBps > 10000) revert InvalidMandate();
        if (m.maxWeightBps != 0 && m.portfolioCap == 0) revert InvalidMandate();
        if (m.expiry != 0 && m.expiry <= block.timestamp) revert InvalidMandate();
        if (tokens.length == 0 || tokens.length > 32) revert InvalidMandate();
        if (tokens.length != spacings.length) revert InvalidMandate();

        // clear old allowlist + spacings
        for (uint256 i = 0; i < _allowed.length; i++) {
            allowedToken[_allowed[i]] = false;
            delete tickSpacing[_allowed[i]];
        }
        delete _allowed;
        for (uint256 i = 0; i < tokens.length; i++) {
            address t = tokens[i];
            int24 sp = spacings[i];
            if (t == address(0) || t == usdc) revert InvalidMandate();
            if (sp <= 0) revert InvalidMandate();
            if (!allowedToken[t]) {
                allowedToken[t] = true;
                _allowed.push(t);
            }
            tickSpacing[t] = sp;
        }
        mandate = m;
        emit MandateUpdated(mandateDigest(), m.expiry, m.perTxCap, m.dailyCap, m.portfolioCap, m.maxWeightBps);
    }

    function _transfer(address token, address to, uint256 amount) internal returns (bool) {
        (bool ok, bytes memory data) = token.call(abi.encodeWithSelector(IERC20.transfer.selector, to, amount));
        return ok && (data.length == 0 || abi.decode(data, (bool)));
    }
}
