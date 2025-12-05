// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import {SedaDataTypes} from "./SedaDataTypes.sol";

/**
 * @title ISedaCore
 * @notice Interface for SEDA Prover Contract
 * @dev Acts as bridge between EVM chains and SEDA network
 */
interface ISedaCore {
    /**
     * @notice Posts a data request to SEDA network
     * @param inputs Request parameters (program ID, gas limits, inputs, etc.)
     * @return requestId Unique identifier for this request
     */
    function postRequest(
        SedaDataTypes.RequestInputs memory inputs
    ) external payable returns (bytes32 requestId);

    /**
     * @notice Retrieves verified result for a request
     * @param requestId Request identifier from postRequest()
     * @return result Verified result with consensus flag
     */
    function getResult(
        bytes32 requestId
    ) external view returns (SedaDataTypes.Result memory result);
}
