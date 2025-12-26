# Market Mechanics Explanation - CORRECTED

## Initial State (50/50)
```
Pool Reserves:
- YES: 5000 tokens
- NO:  5000 tokens
Price: YES 50%, NO 50%
```

## When User Buys YES Tokens

### Step 1: User provides $100 collateral
- Router splits collateral into YES and NO tokens (50/50 split)
- User now has: 50 YES + 50 NO tokens

### Step 2: Router swaps NO → YES
- User gives pool: 50 NO tokens
- Pool gives user: YES tokens (calculated by constant product formula)

### Step 3: Pool Reserves Update
```
Before: YES=5000, NO=5000, k=25,000,000
After:  YES=4950, NO=5050, k=24,997,500 (maintained)
```

### Step 4: Price Updates (CORRECTED FORMULA)
```
Price Formula (for prediction markets):
- YES price = (NO reserves / total) * 100
- NO price = (YES reserves / total) * 100

New Price:
- YES: (5050 / 10000) * 100 = 50.5% ⬆️ (INCREASED) ✅
- NO:  (4950 / 10000) * 100 = 49.5% ⬇️ (DECREASED) ✅
```

## Key Points - CORRECTED

✅ **Pool's YES reserves DECREASE** (correct - tokens leave the pool)
✅ **User's YES shares INCREASE** (correct - user receives tokens)
✅ **YES price INCREASES** ✅ (CORRECT - becomes more likely/expensive)
✅ **NO price DECREASES** ✅ (CORRECT - becomes less likely/cheaper)

## Why This Makes Sense

In prediction markets with constant product formula:
- The price is **INVERSE** of reserves: `price_YES = reserves_NO / total`
- When YES reserves decrease (people buy YES), NO reserves increase
- YES price = NO reserves / total → **INCREASES** ✅
- NO price = YES reserves / total → **DECREASES** ✅

This is the correct behavior for prediction markets:
- More demand for YES → YES becomes scarcer → YES price increases
- Less demand for NO → NO becomes more abundant → NO price decreases

## Visual Example

```
Initial:  [YES: 5000] [NO: 5000] → YES 50%, NO 50%

Buy YES:  [YES: 4950] [NO: 5050] → YES 50.5%, NO 49.5%
          ⬇️ decreased          ⬆️ increased
          BUT price INCREASES!   BUT price DECREASES!
          
User now holds YES tokens (their shares increased)
Pool has fewer YES tokens (pool reserves decreased)
YES price INCREASED (correct behavior!)
```

## The Bug That Was Fixed

**Previous (WRONG) Implementation:**
```solidity
price = (reserves[outcome] * 10000) / total
// This made YES price decrease when YES reserves decreased ❌
```

**Correct Implementation:**
```solidity
// Binary market:
price_YES = (reserves_NO * 10000) / total
price_NO = (reserves_YES * 10000) / total
// This makes YES price increase when YES reserves decrease ✅
```

## Conclusion

Your teammate is **100% CORRECT**! When someone buys YES tokens:
- ✅ Pool's YES reserves decrease (tokens leave the pool)
- ✅ User's YES shares increase (user receives tokens)
- ✅ **YES price INCREASES** ✅ (becomes more likely/expensive)
- ✅ **NO price DECREASES** ✅ (becomes less likely/cheaper)

The bug has been fixed in the `calculatePrice()` function!

