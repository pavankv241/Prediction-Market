// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

contract MockConditionalTokens {
    // token balances per address per positionId
    mapping(address => mapping(uint256 => uint256)) public balanceOf;

    // conditionId => payouts
    mapping(bytes32 => uint256[]) public payoutsByCondition;

    event TransferSingle(address indexed operator, address indexed from, address indexed to, uint256 id, uint256 value);

    function prepareCondition(address oracle, bytes32 questionId, uint outcomeSlotCount) external pure returns (bytes32 conditionId) {
        conditionId = keccak256(abi.encodePacked(oracle, questionId, outcomeSlotCount));
    }

    function splitPosition(IERC20 collateralToken, bytes32, bytes32 conditionId, uint256[] calldata partition, uint256 amount) external {
        // Pull collateral
        require(collateralToken.transferFrom(msg.sender, address(this), amount), "collateral xfer");
        // Mint equal amount of each outcome position to caller
        for (uint256 i = 0; i < partition.length; i++) {
            uint256 id = _positionId(collateralToken, conditionId, partition[i]);
            balanceOf[msg.sender][id] += amount;
            emit TransferSingle(msg.sender, address(0), msg.sender, id, amount);
        }
    }

    function mergePositions(IERC20 collateralToken, bytes32, bytes32 conditionId, uint256[] calldata partition, uint256 amount) external {
        // Burn equal amounts of each outcome from caller and return collateral
        for (uint256 i = 0; i < partition.length; i++) {
            uint256 id = _positionId(collateralToken, conditionId, partition[i]);
            require(balanceOf[msg.sender][id] >= amount, "insufficient pos");
            balanceOf[msg.sender][id] -= amount;
            emit TransferSingle(msg.sender, msg.sender, address(0), id, amount);
        }
        require(collateralToken.transfer(msg.sender, amount), "collateral return");
    }

    function redeemPositions(IERC20 collateralToken, bytes32, bytes32 conditionId, uint256[] calldata indexSets) external returns (uint256)
    {
        uint256[] memory pay = payoutsByCondition[conditionId];
        require(pay.length > 0, "no payouts");
        uint256 n = indexSets.length;
        uint256 totalSlots = n; // assume one-hot partition of outcomes
        uint256 totalRedeem;
        for (uint256 i = 0; i < n; i++) {
            uint256 id = _positionId(collateralToken, conditionId, indexSets[i]);
            uint256 bal = balanceOf[msg.sender][id];
            if (bal == 0) continue;
            // find outcome index
            uint256 outcome = _bitIndex(indexSets[i]);
            uint256 numerator = pay[outcome];
            uint256 amount = (bal * numerator) / totalSlots;
            balanceOf[msg.sender][id] = 0;
            totalRedeem += amount;
            emit TransferSingle(msg.sender, msg.sender, address(0), id, bal);
        }
        if (totalRedeem > 0) require(collateralToken.transfer(msg.sender, totalRedeem), "redeem xfer");
        return totalRedeem;
    }

    function reportPayouts(bytes32 conditionId, uint256[] calldata payouts) external {
        // Store payouts by conditionId for redemption (conditionId matches what redeemPositions uses)
        payoutsByCondition[conditionId] = payouts;
    }

    function safeTransferFrom(address from, address to, uint256 id, uint256 amount, bytes calldata) external {
        require(balanceOf[from][id] >= amount, "insufficient");
        balanceOf[from][id] -= amount;
        balanceOf[to][id] += amount;
        emit TransferSingle(msg.sender, from, to, id, amount);
    }

    function setApprovalForAll(address, bool) external pure {}

    function _positionId(IERC20 collateralToken, bytes32 conditionId, uint256 indexSet) internal pure returns (uint256) {
        bytes32 colId = keccak256(abi.encode(bytes32(0), conditionId, indexSet));
        return uint256(keccak256(abi.encode(collateralToken, colId)));
    }

    function _bitIndex(uint256 v) internal pure returns (uint256 idx) {
        require(v != 0 && (v & (v - 1)) == 0, "not power of two");
        idx = 0;
        while (v > 1) { v >>= 1; idx++; }
    }
}


