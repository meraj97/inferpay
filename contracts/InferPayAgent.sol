// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

// contracts/InferPayAgent.sol
//
// Deployed on Arc testnet.
// Manages per-user spending limits and authorizes inference payments.
// The backend calls `authorizeDebit` before executing a Circle transfer,
// and calls `recordPayment` after the transfer confirms.

interface IERC20 {
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function transfer(address to, uint256 amount) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
    function allowance(address owner, address spender) external view returns (uint256);
}

contract InferPayAgent {
    // ── State ────────────────────────────────────────────────────────────────

    address public owner;
    address public usdcToken;       // USDC contract on Arc testnet
    address public agentTreasury;   // Receives inference payments

    uint256 public costPerInference; // in USDC micro-units (6 decimals)
    uint256 public defaultSpendLimit; // max USDC per user per day

    struct UserAccount {
        bool registered;
        uint256 dailyLimit;       // user-specific daily spend limit (USDC)
        uint256 spentToday;       // amount spent today
        uint256 lastResetDay;     // unix day of last reset
        uint256 totalInferences;  // lifetime inference count
        uint256 totalSpent;       // lifetime USDC spent
    }

    mapping(address => UserAccount) public accounts;

    // ── Events ────────────────────────────────────────────────────────────────

    event UserRegistered(address indexed user, uint256 dailyLimit);
    event InferenceCharged(address indexed user, uint256 amount, bytes32 inferenceId);
    event SpendLimitUpdated(address indexed user, uint256 newLimit);
    event CostUpdated(uint256 newCost);
    event Withdrawal(address indexed to, uint256 amount);

    // ── Modifiers ─────────────────────────────────────────────────────────────

    modifier onlyOwner() {
        require(msg.sender == owner, "Not owner");
        _;
    }

    modifier onlyRegistered() {
        require(accounts[msg.sender].registered, "User not registered");
        _;
    }

    // ── Constructor ───────────────────────────────────────────────────────────

    constructor(address _usdcToken, address _agentTreasury, uint256 _costPerInference) {
        owner = msg.sender;
        usdcToken = _usdcToken;
        agentTreasury = _agentTreasury;
        costPerInference = _costPerInference;
        defaultSpendLimit = 1_000_000; // $1 USDC per day default
    }

    // ── User registration ─────────────────────────────────────────────────────

    function register() external {
        require(!accounts[msg.sender].registered, "Already registered");
        accounts[msg.sender] = UserAccount({
            registered: true,
            dailyLimit: defaultSpendLimit,
            spentToday: 0,
            lastResetDay: _today(),
            totalInferences: 0,
            totalSpent: 0
        });
        emit UserRegistered(msg.sender, defaultSpendLimit);
    }

    // ── Core: authorize + charge ──────────────────────────────────────────────

    /**
     * Authorize and execute a per-inference USDC payment.
     * Called by backend after Circle transfer confirms.
     *
     * @param user        The user's wallet address
     * @param inferenceId Unique ID for this inference (for dedup/audit)
     */
    function recordPayment(address user, bytes32 inferenceId) external onlyOwner {
        UserAccount storage acc = accounts[user];
        require(acc.registered, "User not registered");

        // Reset daily counter if it's a new day
        if (_today() > acc.lastResetDay) {
            acc.spentToday = 0;
            acc.lastResetDay = _today();
        }

        require(
            acc.spentToday + costPerInference <= acc.dailyLimit,
            "Daily spend limit exceeded"
        );

        acc.spentToday += costPerInference;
        acc.totalInferences += 1;
        acc.totalSpent += costPerInference;

        emit InferenceCharged(user, costPerInference, inferenceId);
    }

    /**
     * Check if a user is allowed to run an inference right now.
     * Frontend can call this before submitting to get early rejection.
     */
    function canInfer(address user) external view returns (bool allowed, string memory reason) {
        UserAccount storage acc = accounts[user];
        if (!acc.registered) return (false, "Not registered");

        uint256 spentToday = acc.spentToday;
        if (_today() > acc.lastResetDay) spentToday = 0;

        if (spentToday + costPerInference > acc.dailyLimit)
            return (false, "Daily limit exceeded");

        uint256 balance = IERC20(usdcToken).balanceOf(user);
        if (balance < costPerInference)
            return (false, "Insufficient USDC balance");

        return (true, "");
    }

    // ── Account info ──────────────────────────────────────────────────────────

    function getAccount(address user) external view returns (
        bool registered,
        uint256 dailyLimit,
        uint256 spentToday,
        uint256 remainingToday,
        uint256 totalInferences,
        uint256 totalSpent
    ) {
        UserAccount storage acc = accounts[user];
        uint256 spent = (_today() > acc.lastResetDay) ? 0 : acc.spentToday;
        uint256 remaining = acc.dailyLimit > spent ? acc.dailyLimit - spent : 0;
        return (
            acc.registered,
            acc.dailyLimit,
            spent,
            remaining,
            acc.totalInferences,
            acc.totalSpent
        );
    }

    // ── Admin ─────────────────────────────────────────────────────────────────

    function setCost(uint256 _cost) external onlyOwner {
        costPerInference = _cost;
        emit CostUpdated(_cost);
    }

    function setUserLimit(address user, uint256 limit) external onlyOwner {
        accounts[user].dailyLimit = limit;
        emit SpendLimitUpdated(user, limit);
    }

    function setDefaultLimit(uint256 limit) external onlyOwner {
        defaultSpendLimit = limit;
    }

    function withdraw(uint256 amount) external onlyOwner {
        require(IERC20(usdcToken).transfer(owner, amount), "Transfer failed");
        emit Withdrawal(owner, amount);
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    function _today() internal view returns (uint256) {
        return block.timestamp / 86400;
    }
}
