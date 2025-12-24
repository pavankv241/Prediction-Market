# SEDA Prover Integration Issue - Base Sepolia

## Current Status

**Issue:** The `postRequest` call to SEDA Prover on Base Sepolia is reverting without a clear error message.

**Prover Address:** `0xffDB1d9bBE4D56780143428450c4C2058061E6F3` (Base Sepolia)

## What We've Verified

1. ✅ Prover contract exists at address (342 bytes of code)
2. ✅ Market has ended (current time > endTime)
3. ✅ Market not resolved
4. ✅ Oracle type matches
5. ✅ Oracle program registered
6. ✅ Fee amount tried: 0.0003 ETH and 0.01 ETH (both revert)
7. ✅ Parameters match documentation values

## Current Parameters

```solidity
GAS_PRICE = 2000
EXEC_GAS_LIMIT = 10000000000000
TALLY_GAS_LIMIT = 10000000000000
REPLICATION_FACTOR = 3
```

## Possible Causes

1. **Interface Mismatch**: The actual SEDA Prover contract might have a different interface than our `ISedaCore`
2. **Parameter Validation**: The Prover might have validation that rejects our parameters
3. **Fee Calculation**: The fee might need to be calculated differently based on gas limits
4. **Network-Specific Requirements**: Base Sepolia might have specific requirements not documented

## Next Steps to Debug

1. **Check SEDA EVM Contracts Repository**
   - Repository: https://github.com/sedaprotocol/seda-evm-contracts
   - Verify the actual Prover contract interface
   - Check for any Base Sepolia-specific requirements

2. **Inspect BaseScan**
   - URL: https://sepolia.basescan.org/address/0xffDB1d9bBE4D56780143428450c4C2058061E6F3
   - Look for successful `postRequest` transactions
   - Compare parameters used in successful calls

3. **Contact SEDA Team**
   - Discord: SEDA Discord server
   - Check if Base Sepolia Prover is fully operational
   - Ask for example `postRequest` call parameters

4. **Try Different Approaches**
   - Use SEDA SDK/CLI tools if available
   - Check if there's a wrapper contract or different entry point
   - Verify if the Prover requires pre-approval or registration

## Workaround

For now, we can use **admin resolution** as a fallback:
- Market resolution works via `factory.resolveMarket()`
- Users can claim winnings
- Full workflow is functional except SEDA oracle resolution

## Files to Check

- `contracts/interfaces/ISedaCore.sol` - Our interface definition
- `contracts/interfaces/SedaDataTypes.sol` - Data structure definitions
- `contracts/SEDAResolutionModule.sol` - Our implementation

## Resources

- SEDA Documentation: https://docs.seda.xyz
- SEDA Prover Deployments: https://docs.seda.xyz/home/for-developers/seda-core/prover-contract-deployments
- SEDA EVM Contracts: https://github.com/sedaprotocol/seda-evm-contracts

