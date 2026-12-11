// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

contract MockERC20 {
    string public name;
    string public symbol;
    uint8 public decimals;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);

    constructor(string memory n, string memory s, uint8 d) {
        name = n;
        symbol = s;
        decimals = d;
    }

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
        totalSupply += amount;
        emit Transfer(address(0), to, amount);
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        return _transfer(msg.sender, to, amount);
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        emit Approval(msg.sender, spender, amount);
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        uint256 a = allowance[from][msg.sender];
        require(a >= amount, "allowance");
        if (a != type(uint256).max) allowance[from][msg.sender] = a - amount;
        return _transfer(from, to, amount);
    }

    function _transfer(address from, address to, uint256 amount) internal returns (bool) {
        require(balanceOf[from] >= amount, "balance");
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
        emit Transfer(from, to, amount);
        return true;
    }
}

interface IMintable {
    function mint(address to, uint256 amount) external;
}

/// @notice Fixed-rate Slipstream-style venue for the local EVM demo.
///         rate[token] = token base units received per 1 USDC (1e6 USDC base units).
contract MockRouter {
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

    mapping(address => uint256) public rate;
    address public callbackTarget;
    bytes public callbackData;

    function setRate(address token, uint256 r) external {
        rate[token] = r;
    }

    function setCallback(address t, bytes calldata d) external {
        callbackTarget = t;
        callbackData = d;
    }

    function exactInputSingle(ExactInputSingleParams calldata p) external returns (uint256 out) {
        require(block.timestamp <= p.deadline, "deadline");
        require(MockERC20(p.tokenIn).transferFrom(msg.sender, address(this), p.amountIn), "pull");

        // optional reentrancy attempt: failure is ignored so the outer swap can complete
        if (callbackTarget != address(0)) {
            (bool ok, ) = callbackTarget.call(callbackData);
            ok;
        }

        out = (p.amountIn * rate[p.tokenOut]) / 1e6;
        require(out >= p.amountOutMinimum, "slippage");
        IMintable(p.tokenOut).mint(p.recipient, out);
    }
}
