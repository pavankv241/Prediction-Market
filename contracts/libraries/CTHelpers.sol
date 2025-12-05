// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

library CTHelpers {
    function indexSetFor(uint256 outcome) internal pure returns (uint256) {
        return 1 << outcome;
    }

    function collectionId(bytes32 parentCollectionId, bytes32 conditionId, uint256 indexSet) internal pure returns (bytes32) {
        return keccak256(abi.encode(parentCollectionId, conditionId, indexSet));
    }

    function positionId(IERC20 collateralToken, bytes32 _collectionId) internal pure returns (uint256) {
        return uint256(keccak256(abi.encode(collateralToken, _collectionId)));
    }

    function positionIdFor(IERC20 collateralToken, bytes32 conditionId, uint256 outcome) internal pure returns (uint256) {
        bytes32 colId = collectionId(bytes32(0), conditionId, indexSetFor(outcome));
        return positionId(collateralToken, colId);
    }
}


