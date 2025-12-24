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
        uint128 gasPrice;           // aSEDA tokens per gas unit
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
        bytes32 drId;               // Data Request Identifier
        uint128 gasUsed;            // Gas used by the complete data request execution
        uint64 blockHeight;         // Block Height at which data request was finalized
        uint64 blockTimestamp;      // The timestamp of the block the data result is included
        bool consensus;             // Whether consensus was reached (≥ 66%)
        uint8 exitCode;             // Exit code of Tally WASM binary execution
        string version;             // Semantic Version
        bytes result;               // Result from Tally WASM binary execution
        bytes paybackAddress;       // Payback address set by the relayer
        bytes sedaPayload;          // Payload set by SEDA Protocol
    }
}
