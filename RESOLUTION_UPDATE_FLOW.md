# Market Resolution Update Flow

## Scenario: Challenge Accepted → Resolution Updated → Users Claim

### Complete Flow

#### Step 1: Market Initially Resolved (Wrong Outcome)
```
Market resolves to Outcome 0 (WRONG)
├── MarketFactory.resolveMarket(conditionId, 0)
├── ConditionalTokens.reportPayouts(questionId, [1, 0])
│   └── Outcome 0 tokens = 1.0 collateral per token
│   └── Outcome 1 tokens = 0.0 collateral per token
└── Users with Outcome 0 can claim (but it's wrong!)
```

#### Step 2: User Challenges Resolution
```
User submits challenge:
├── Proposed Outcome: 1 (CORRECT)
├── Stake: $100 USDC
└── Description: "Source: https://example.com/evidence"
```

#### Step 3: Admin Accepts Challenge
```bash
CHALLENGE_INDEX=0 ACCEPTED=true npx hardhat run scripts/resolve-challenge.js --network <network>
```

**What happens:**
- Challenge status → `Accepted`
- Stake ($100) returned to challenger
- Market resolution still shows Outcome 0 (not updated yet)

#### Step 4: Admin Updates Market Resolution
```bash
NEW_OUTCOME_INDEX=1 npx hardhat run scripts/update-market-resolution.js --network <network>
```

**What happens in `updateMarketResolution()`:**
1. Updates `market.winningOutcome` → 1
2. **Updates ConditionalTokens payouts:**
   ```solidity
   conditionalTokens.reportPayouts(questionId, [0, 1])
   // Outcome 0 tokens = 0.0 collateral per token (was 1.0)
   // Outcome 1 tokens = 1.0 collateral per token (was 0.0)
   ```
3. Emits `MarketResolutionUpdated` event

#### Step 5: Users Claim Winnings

**Users who bet on Outcome 1 (CORRECT):**
```javascript
// User calls claimWinnings
await router.claimWinnings(conditionId);

// Flow:
// 1. Router checks challenge window is closed ✓
// 2. Router transfers user's Outcome 1 tokens to itself
// 3. Router calls conditionalTokens.redeemPositions()
// 4. ConditionalTokens calculates: tokens * payout[1] = tokens * 1.0
// 5. User receives full collateral (1:1 ratio)
```

**Users who bet on Outcome 0 (WRONG):**
```javascript
// User calls claimWinnings
await router.claimWinnings(conditionId);

// Flow:
// 1. Router checks challenge window is closed ✓
// 2. Router transfers user's Outcome 0 tokens to itself
// 3. Router calls conditionalTokens.redeemPositions()
// 4. ConditionalTokens calculates: tokens * payout[0] = tokens * 0.0
// 5. User receives 0 collateral (lost their bet)
```

---

## Key Points

### 1. ConditionalTokens Payouts Are Updated
- When `updateMarketResolution()` is called, it updates the payouts in ConditionalTokens
- This ensures `redeemPositions()` uses the correct payouts
- Users who claim after the update get the correct amount

### 2. Users Who Already Claimed (Before Update)
- If users claimed before the resolution was updated, they received collateral for the wrong outcome
- **This cannot be reversed** - the collateral has already been transferred
- This is why the challenge window exists (30 minutes) to catch errors before many claims

### 3. Challenge Window Protection
- `canClaimWinnings()` blocks claims during the 30-minute window
- This prevents users from claiming on the wrong outcome
- After window closes + challenges resolved, claims are enabled

### 4. Payout Calculation
```solidity
// In ConditionalTokens.redeemPositions()
// For each outcome token the user holds:
collateral = (tokenBalance * payoutNumerator[outcome]) / totalSlots

// Example: User has 100 Outcome 1 tokens
// payoutNumerator[1] = 1 (after update)
// totalSlots = 2 (binary market)
// collateral = (100 * 1) / 2 = 50... wait, that's wrong

// Actually, for binary markets:
// If Outcome 1 wins: payouts = [0, 1]
// User with 100 Outcome 1 tokens gets: 100 * 1 = 100 collateral
// The denominator is the sum of payouts (1), not outcomeCount
```

---

## Technical Details

### ConditionalTokens.reportPayouts()
```solidity
function reportPayouts(bytes32 questionId, uint256[] calldata payouts) external
```

**Important Notes:**
- Standard Gnosis ConditionalTokens may only allow calling this once
- Our MockConditionalTokens allows updating (overwrites previous payouts)
- For production, verify if your ConditionalTokens implementation allows updates
- If not, you may need to use a different ConditionalTokens contract or fork it

### MarketFactory.updateMarketResolution()
```solidity
function updateMarketResolution(bytes32 conditionId, uint256 newWinningOutcome) external
```

**What it does:**
1. Validates admin/owner access
2. Updates `market.winningOutcome`
3. Reconstructs payout array for new outcome
4. Calls `conditionalTokens.reportPayouts()` with new payouts
5. Emits events

**Payout Array Format:**
- Binary market, Outcome 0 wins: `[1, 0]`
- Binary market, Outcome 1 wins: `[0, 1]`
- 3-outcome, Outcome 0 wins: `[3, 0, 0]`
- Invalid market: `[1, 1]` (equal payouts)

---

## User Experience Flow

### Frontend Display

**Before Resolution Update:**
```
Market Status: Resolved (Outcome 0)
Challenge Window: Closed
Your Position: 100 Outcome 1 tokens
Claim Status: [BLOCKED] - Pending challenges exist
```

**After Resolution Update:**
```
Market Status: Resolved (Outcome 1) [UPDATED]
Challenge Window: Closed
Your Position: 100 Outcome 1 tokens
Claim Status: [ENABLED] - You can claim 100 USDC
```

### Claim Process
```javascript
// 1. Check if can claim
const [canClaim, reason] = await challengeModule.canClaimWinnings(conditionId);
// Returns: (true, "") if window closed and no pending challenges

// 2. User clicks "Claim Winnings"
const tx = await router.claimWinnings(conditionId);

// 3. User receives collateral
// - Outcome 1 tokens → 1.0 USDC per token
// - Outcome 0 tokens → 0.0 USDC per token
```

---

## Summary

✅ **When challenge is accepted:**
1. Admin calls `resolveChallenge(challengeId, true)`
2. Admin calls `updateMarketResolution(conditionId, newOutcome)`
3. ConditionalTokens payouts are updated
4. Users can claim winnings for the corrected outcome

✅ **Users claim winnings:**
- Call `router.claimWinnings(conditionId)`
- Router checks challenge window is closed
- Router redeems tokens using updated payouts
- Users receive correct collateral amount

⚠️ **Important:**
- Users who claimed before the update cannot get refunded
- Challenge window (30 minutes) helps prevent premature claims
- Always update resolution after accepting a challenge

