// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import { MockERC20 } from "../mocks/Mocks.sol";
import { TestnetRouter } from "./TestnetRouter.sol";

/// @notice One-transaction testnet bootstrap: mock USDC, mock stock tokens, a
///         constant-product router with seeded reserves, and test USDC for the agent.
///         The caller then deploys MandateAccount against `usdc` and `router`.
contract TestnetFactory {
    address public immutable usdc;
    address public immutable router;
    address[] public tokens;

    constructor(address agent, string[] memory symbols, uint256[] memory pricesUsd8) {
        require(symbols.length == pricesUsd8.length && symbols.length > 0 && symbols.length <= 8, "len");
        require(agent != address(0), "agent");

        MockERC20 u = new MockERC20("Test USD Coin", "tUSDC", 6);
        usdc = address(u);
        TestnetRouter r = new TestnetRouter(usdc);
        router = address(r);

        u.mint(address(this), 5_000_000 * 1e6);
        u.approve(router, type(uint256).max);

        for (uint256 i = 0; i < symbols.length; i++) {
            require(pricesUsd8[i] > 0, "price");
            MockERC20 t = new MockERC20(symbols[i], symbols[i], 8);
            tokens.push(address(t));
            // 100,000 USD of stock at the given price, token 8dp
            uint256 stockSeed = (100_000 * 1e16) / pricesUsd8[i];
            t.mint(address(this), stockSeed);
            t.approve(router, type(uint256).max);
            r.seed(address(t), 100_000 * 1e6, stockSeed);
        }

        u.mint(agent, 10_000 * 1e6);
    }

    function tokenCount() external view returns (uint256) {
        return tokens.length;
    }
}
