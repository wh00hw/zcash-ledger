// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/utils/ReentrancyGuardUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol";

/**
 * @title EavesdropTipping
 * @dev Tipping system for Eavesdrop rooms on Avalanche C-Chain
 *
 * Features:
 * - Lazy room initialization (no gas for room creation)
 * - Tips are locked until organizer withdraws
 * - 10% platform fee on withdrawal
 */
contract EavesdropTipping is
    Initializable,
    UUPSUpgradeable,
    OwnableUpgradeable,
    ReentrancyGuardUpgradeable,
    PausableUpgradeable
{
    // ============ Constants ============

    /// @notice Platform fee in basis points (10% = 1000)
    uint256 public constant PLATFORM_FEE_BPS = 1000;

    /// @notice Maximum basis points (100%)
    uint256 public constant MAX_BPS = 10000;

    /// @notice Minimum tip amount (0.001 AVAX)
    uint256 public constant MIN_TIP_AMOUNT = 1e15;

    // ============ Structs ============

    struct Room {
        address organizer; // Room creator/owner wallet
        uint256 balance; // Accumulated tips
        uint256 totalTipped; // Total ever tipped (for stats)
        bool isOpen; // Can receive tips
        bool exists; // Has received at least one tip
    }

    // ============ State Variables ============

    /// @notice Address receiving platform fees
    address public platformFeeRecipient;

    /// @notice Room data by roomId
    mapping(bytes32 => Room) public rooms;

    /// @notice Tips per user per room (for leaderboard)
    mapping(bytes32 => mapping(address => uint256)) public userTips;

    /// @notice Total platform fees collected (for stats)
    uint256 public totalFeesCollected;

    /// @notice Accumulated platform fees waiting to be withdrawn
    uint256 public unclaimedPlatformFees;

    // ============ Events ============

    event RoomInitialized(bytes32 indexed roomId, address indexed organizer);
    event TipReceived(
        bytes32 indexed roomId,
        address indexed tipper,
        uint256 amount
    );
    event RoomClosed(bytes32 indexed roomId);
    event Withdrawal(
        bytes32 indexed roomId,
        address indexed organizer,
        uint256 amount,
        uint256 platformFee
    );
    event PlatformFeeRecipientUpdated(
        address indexed oldRecipient,
        address indexed newRecipient
    );
    event PlatformFeesWithdrawn(address indexed recipient, uint256 amount);

    // ============ Errors ============

    error RoomNotOpen();
    error RoomNotExists();
    error RoomStillOpen();
    error NotOrganizer();
    error NoBalance();
    error TipTooSmall();
    error ZeroAddress();
    error TransferFailed();

    // ============ Modifiers ============

    // ============ Initializer ============

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    /**
     * @notice Initialize the contract
     * @param _platformFeeRecipient Address to receive platform fees
     */
    function initialize(address _platformFeeRecipient) external initializer {
        if (_platformFeeRecipient == address(0)) revert ZeroAddress();

        __Ownable_init(msg.sender);
        __UUPSUpgradeable_init();
        __ReentrancyGuard_init();
        __Pausable_init();

        platformFeeRecipient = _platformFeeRecipient;
    }

    // ============ Core Functions ============

    /**
     * @notice Helper to calculate the deterministic roomId
     * @param roomIdentifier The string identifier of the room (e.g. from URL)
     * @param organizer The address of the room organizer
     */
    function getRoomId(
        string calldata roomIdentifier,
        address organizer
    ) public pure returns (bytes32) {
        return keccak256(abi.encodePacked(organizer, roomIdentifier));
    }

    /**
     * @notice Send a tip to a room (lazy initializes room on first tip)
     * @param roomIdentifier The string identifier of the room
     * @param organizer The room organizer's wallet address
     * @dev Room ID is deterministically derived from organizer + identifier, preventing hijacking
     */
    function tip(
        string calldata roomIdentifier,
        address organizer
    ) external payable nonReentrant whenNotPaused {
        if (msg.value < MIN_TIP_AMOUNT) revert TipTooSmall();
        if (organizer == address(0)) revert ZeroAddress();

        bytes32 roomId = getRoomId(roomIdentifier, organizer);
        Room storage room = rooms[roomId];

        // Lazy initialization on first tip
        if (!room.exists) {
            room.organizer = organizer;
            room.isOpen = true;
            room.exists = true;
            emit RoomInitialized(roomId, organizer);
        }

        // Verify room is still accepting tips
        if (!room.isOpen) revert RoomNotOpen();

        // Record tip
        room.balance += msg.value;
        room.totalTipped += msg.value;
        userTips[roomId][msg.sender] += msg.value;

        emit TipReceived(roomId, msg.sender, msg.value);
    }

    /**
     * @notice Close room and withdraw
     * @dev Alias for withdraw since withdraw now closes the room automatically
     * @param roomIdentifier The room identifier
     */
    function closeAndWithdraw(
        string calldata roomIdentifier
    ) external nonReentrant {
        _executeWithdrawal(roomIdentifier);
    }

    /**
     * @notice Internal withdrawal logic
     * @dev Closes the room if open. Accumulates platform fee instead of sending immediately.
     * @param roomIdentifier The room identifier
     */
    function _executeWithdrawal(string calldata roomIdentifier) internal {
        bytes32 roomId = getRoomId(roomIdentifier, msg.sender);

        Room storage room = rooms[roomId];

        // Organizer check implicitly handled by ID derivation (roomId derived from msg.sender)
        // If room doesn't exist for this sender, it will revert with RoomNotExists or NoBalance
        if (!room.exists) revert RoomNotExists();

        // Double check organizer matches just to be safe (redundant with derivation but good for clarity)
        if (room.organizer != msg.sender) revert NotOrganizer();

        // Auto-close room if still open
        if (room.isOpen) {
            room.isOpen = false;
            emit RoomClosed(roomId);
        }

        if (room.balance == 0) revert NoBalance();

        uint256 totalBalance = room.balance;
        uint256 platformFee = (totalBalance * PLATFORM_FEE_BPS) / MAX_BPS;
        uint256 netOrganizerAmount = totalBalance - platformFee;

        // Reset balance before transfers (CEI)
        room.balance = 0;

        // Update total stats
        totalFeesCollected += platformFee;

        // Accumulate platform fee (do not send yet)
        unclaimedPlatformFees += platformFee;

        // Pay Organizer Immediately
        (bool successOrganizer, ) = payable(room.organizer).call{
            value: netOrganizerAmount
        }("");
        if (!successOrganizer) revert TransferFailed();

        emit Withdrawal(
            roomId,
            room.organizer,
            netOrganizerAmount,
            platformFee
        );
    }

    /**
     * @notice Withdraw accumulated platform fees
     * @dev Can only be called by owner (platform admin)
     */
    function withdrawPlatformFees() external onlyOwner nonReentrant {
        uint256 amount = unclaimedPlatformFees;
        if (amount == 0) revert NoBalance();

        unclaimedPlatformFees = 0;

        (bool success, ) = payable(platformFeeRecipient).call{value: amount}(
            ""
        );
        if (!success) revert TransferFailed();

        emit PlatformFeesWithdrawn(platformFeeRecipient, amount);
    }

    // ============ View Functions ============

    /**
     * @notice Get room information
     * @param roomId The room ID
     */
    function getRoomInfo(
        bytes32 roomId
    )
        external
        view
        returns (
            address organizer,
            uint256 balance,
            uint256 totalTipped,
            bool isOpen,
            bool exists
        )
    {
        Room storage room = rooms[roomId];
        return (
            room.organizer,
            room.balance,
            room.totalTipped,
            room.isOpen,
            room.exists
        );
    }

    /**
     * @notice Get user's total tips for a room
     */
    function getUserTips(
        bytes32 roomId,
        address user
    ) external view returns (uint256) {
        return userTips[roomId][user];
    }



    // ============ Admin Functions ============

    /**
     * @notice Update platform fee recipient
     */
    function setPlatformFeeRecipient(address newRecipient) external onlyOwner {
        if (newRecipient == address(0)) revert ZeroAddress();
        address oldRecipient = platformFeeRecipient;
        platformFeeRecipient = newRecipient;
        emit PlatformFeeRecipientUpdated(oldRecipient, newRecipient);
    }

    /**
     * @notice Pause the contract (emergency)
     */
    function pause() external onlyOwner {
        _pause();
    }

    /**
     * @notice Unpause the contract
     */
    function unpause() external onlyOwner {
        _unpause();
    }

    // ============ UUPS Upgrade ============

    function _authorizeUpgrade(
        address newImplementation
    ) internal override onlyOwner {}

    function version() external pure returns (string memory) {
        return "2.1.0";
    }
}
