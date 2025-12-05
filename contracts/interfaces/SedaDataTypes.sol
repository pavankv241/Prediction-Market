// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

/**
 * @title SedaDataTypes
 * @notice Data structures for SEDA oracle integration
 */
library SedaDataTypes {
    /**
     * @notice Request inputs for SEDA data request
     */
    struct RequestInputs {
        bytes32 execProgramId;      // Oracle Program to execute
        bytes32 tallyProgramId;     // Tally Program (usually same)
        uint256 gasPrice;           // aSEDA tokens per gas unit
        uint64 execGasLimit;        // Gas limit for execution
        uint64 tallyGasLimit;       // Gas limit for tally
        uint16 replicationFactor;   // Number of overlay nodes
        bytes execInputs;           // JSON inputs for Oracle Program
        bytes tallyInputs;          // Tally inputs (usually empty)
        bytes consensusFilter;      // Consensus algorithm (hex"00" = None)
        bytes memo;                 // Optional metadata
    }

    /**
     * @notice Result from SEDA data request
     */
    struct Result {
        bytes result;               // Encoded result data
        bool consensus;             // Whether consensus was reached
        uint256 blockHeight;        // SEDA Chain block height
        bytes32 exitCode;           // Execution status
    }
}
