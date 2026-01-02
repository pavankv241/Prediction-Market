# How to See Write Functions on Block Explorer for Proxy Contracts

## The Problem

When you look at a proxy address on Arbiscan, you see:
- "Sorry, no public Write functions were found for this contract"

This happens because:
1. The proxy contract (ERC1967Proxy) doesn't have those functions
2. The functions are in the **implementation contract** (MarketFactory, Router, etc.)
3. The explorer doesn't automatically know which implementation to use

## Solution: Verify Contract with Implementation ABI

You need to **verify the proxy contract using the implementation contract's source code**.

### Step-by-Step on Arbiscan

1. **Go to your proxy address** (e.g., `0xEe34408Cd579B410C9bf61A473671477Fdb3C2a2`)

2. **Click "Contract" tab**

3. **Click "Verify and Publish"** (top right)

4. **Select verification method:**
   - Choose "Via Standard JSON Input" (recommended)
   - Or "Via Solidity (Single file)"

5. **Enter contract details:**
   - **Compiler Type**: Solidity (Single file) or Standard JSON Input
   - **Compiler Version**: Check your `hardhat.config.js` for Solidity version (probably `0.8.19`)
   - **License**: MIT

6. **Paste the implementation contract source code:**
   - For MarketFactory proxy → paste `MarketFactory.sol` source
   - For Router proxy → paste `PredictionMarketRouter.sol` source
   - For SEDA Module → paste `SEDAResolutionModule.sol` source

7. **Important**: You need to include all imports! Use "Standard JSON Input" method:
   - Go to `artifacts/build-info/` folder
   - Find the latest build info JSON file
   - Copy the entire `input` section
   - Paste it in the verification form

8. **Click "Verify and Publish"**

9. **After verification**, go back to "Write Contract" tab
   - Now you'll see all functions including `upgradeTo()`

## Alternative: Use Script (Easier)

Since verification can be tricky, it's easier to use a script:

```bash
npx hardhat run scripts/upgrade-contracts.js --network arbitrumSepolia
```

Or call directly:

```javascript
const Factory = await ethers.getContractFactory("MarketFactory");
const factory = Factory.attach(proxyAddress);
await factory.upgradeTo(newImplAddress);
```

## Quick Verification Script

I can create a script that generates the verification data for you. Would you like that?

## Why This Happens

- **Proxy Contract**: Just a delegate call wrapper (ERC1967Proxy)
- **Implementation Contract**: Has all the actual functions
- **Explorer**: Needs to know which ABI to use
- **Solution**: Verify with implementation source code

## Your Proxy Addresses

- MarketFactory: `0xEe34408Cd579B410C9bf61A473671477Fdb3C2a2`
- Router: `0x2A7A9F493d4cF7478c4B485e17a7EBeF33844B62`
- SEDA Module: `0xFfd2F1A74Db5a24c00561aa518C146D246e1F61E`

