// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

interface IMarketFactory {
    struct Market {
        address fpmm;
        uint32 createdAt;
        uint32 endTime;
        uint8 outcomeCount;
        bool resolved;
        address creator;
        uint256 winningOutcome;
        bytes32 oracleType;     // Oracle type identifier
        uint256 resolutionTime; // Timestamp when market was resolved (for challenge window)
    }

    function markets(bytes32 conditionId) external view returns (Market memory);
    function getMarket(bytes32 conditionId) external view returns (Market memory);
    function getOracleData(bytes32 conditionId) external view returns (bytes memory);
    function getOutcomeLabel(bytes32 conditionId, uint256 index) external view returns (string memory);
    function getQuestion(bytes32 conditionId) external view returns (string memory);
    function createMarket(
        string calldata question,
        string[] calldata labels,
        uint256 endTime,
        uint256 initialLiquidity,
        uint256[] calldata initialOdds,
        bytes32 oracleType,
        bytes calldata oracleData
    ) external returns (bytes32);
    function resolveMarket(bytes32 conditionId, uint256 winningOutcome) external;
    function resolveMarketInternal(bytes32 conditionId, uint256 winningOutcome) external;
}
