// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

interface IERC20T {
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function approve(address spender, uint256 amount) external returns (bool);
    function balanceOf(address who) external view returns (uint256);
}

/// @notice Constant-product AMM behind the Slipstream `exactInputSingle` shape.
///         Testnet only: reserves are seeded by TestnetFactory; there is no real
///         tokenized-stock liquidity on Base Sepolia.
contract TestnetRouter {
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

    address public immutable usdc;
    mapping(address => uint256) public reserveUsdc;
    mapping(address => uint256) public reserveToken;

    event Seeded(address indexed token, uint256 usdcAmount, uint256 stockAmount);
    event Swap(address indexed token, uint256 usdcIn, uint256 stockOut, address indexed to);

    constructor(address _usdc) {
        require(_usdc.code.length > 0, "usdc");
        usdc = _usdc;
    }

    function seed(address token, uint256 usdcAmount, uint256 stockAmount) external {
        require(token != address(0) && token != usdc, "token");
        require(IERC20T(usdc).transferFrom(msg.sender, address(this), usdcAmount), "pull usdc");
        require(IERC20T(token).transferFrom(msg.sender, address(this), stockAmount), "pull stock");
        reserveUsdc[token] += usdcAmount;
        reserveToken[token] += stockAmount;
        emit Seeded(token, usdcAmount, stockAmount);
    }

    function quote(address token, uint256 usdcIn) external view returns (uint256 out) {
        uint256 rU = reserveUsdc[token];
        uint256 rT = reserveToken[token];
        if (rU == 0 || rT == 0) return 0;
        uint256 a = usdcIn * 997;
        out = (a * rT) / (rU * 1000 + a);
    }

    function exactInputSingle(ExactInputSingleParams calldata p) external returns (uint256 out) {
        require(p.tokenIn == usdc, "tokenIn");
        require(block.timestamp <= p.deadline, "deadline");
        uint256 rU = reserveUsdc[p.tokenOut];
        uint256 rT = reserveToken[p.tokenOut];
        require(rU > 0 && rT > 0, "no pool");
        require(IERC20T(usdc).transferFrom(msg.sender, address(this), p.amountIn), "pull");

        uint256 a = p.amountIn * 997;
        out = (a * rT) / (rU * 1000 + a);
        require(out >= p.amountOutMinimum, "slippage");

        reserveUsdc[p.tokenOut] = rU + p.amountIn;
        reserveToken[p.tokenOut] = rT - out;
        require(IERC20T(p.tokenOut).transfer(p.recipient, out), "out");
        emit Swap(p.tokenOut, p.amountIn, out, p.recipient);
    }
}
