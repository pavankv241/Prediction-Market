// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import {ISedaCore} from "../interfaces/ISedaCore.sol";
import {SedaDataTypes} from "../interfaces/SedaDataTypes.sol";

/**
 * @title MockSedaCore
 * @notice Mock implementation of SEDA Prover Contract for testing
 * @dev Simulates SEDA oracle behavior without actual off-chain network
 */
contract MockSedaCore is ISedaCore {
    // Storage for posted requests
    mapping(bytes32 => SedaDataTypes.RequestInputs) public requests;
    mapping(bytes32 => SedaDataTypes.Result) public results;

    uint256 public requestCounter;

    // Admin can set results manually for testing
    address public admin;

    modifier onlyAdmin() {
        require(msg.sender == admin, "!admin");
        _;
    }

    constructor() {
        admin = msg.sender;
    }

    /**
     * @notice Posts a data request (mock - just stores it)
     * @param inputs Request parameters
     * @return requestId Unique identifier for this request
     */
    function postRequest(
        SedaDataTypes.RequestInputs memory inputs
    ) external payable override returns (bytes32 requestId) {
        requestCounter++;
        requestId = keccak256(abi.encodePacked(requestCounter, block.timestamp, msg.sender));

        requests[requestId] = inputs;

        return requestId;
    }

    /**
     * @notice Retrieves result for a request
     * @param requestId Request identifier
     * @return result Verified result with consensus flag
     */
    function getResult(
        bytes32 requestId
    ) external view override returns (SedaDataTypes.Result memory result) {
        return results[requestId];
    }

    /**
     * @notice Admin function to set result manually (for testing)
     * @param requestId The request to fulfill
     * @param outcome The outcome value (0, 1, 2, etc. or type(uint256).max for invalid)
     * @param consensus Whether consensus was reached
     */
    function setResult(
        bytes32 requestId,
        uint256 outcome,
        bool consensus
    ) external onlyAdmin {
        // Encode outcome as uint128 in first 16 bytes (SEDA format)
        bytes memory resultBytes = new bytes(16);

        // Put the outcome in the last byte (little-endian uint128)
        assembly {
            mstore(add(resultBytes, 32), shl(120, outcome))
        }

        results[requestId] = SedaDataTypes.Result({
            result: resultBytes,
            consensus: consensus,
            blockHeight: block.number,
            exitCode: bytes32(0)
        });
    }

    /**
     * @notice Convenience function to simulate successful oracle resolution
     * @param requestId The request to fulfill
     * @param outcome The winning outcome
     */
    function fulfillRequest(bytes32 requestId, uint256 outcome) external onlyAdmin {
        // Encode outcome as uint128 in first 16 bytes (SEDA format)
        bytes memory resultBytes = new bytes(16);

        // Put the outcome in the last byte (little-endian uint128)
        assembly {
            mstore(add(resultBytes, 32), shl(120, outcome))
        }

        results[requestId] = SedaDataTypes.Result({
            result: resultBytes,
            consensus: true,
            blockHeight: block.number,
            exitCode: bytes32(0)
        });
    }
}
