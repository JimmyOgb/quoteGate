export declare const ATLANTIC_CONFIG: {
    readonly name: "Pharos Atlantic Testnet";
    readonly version: "v0.19.0";
    readonly chainId: 688689;
    readonly nativeSymbol: "PROS";
    readonly rpcUrl: "https://atlantic.dplabs-internal.com";
    readonly explorerUrl: "https://atlantic.pharosscan.xyz";
};
export declare const ATLANTIC_CONTRACTS: {
    readonly sponsorRegistry: "0x6971878d08a820dcd2ac83a879752788ade4f6c5";
    readonly challengeSponsor: "0xfa219F1493D5ee63cEbC266327E40F0A299D431B";
    readonly targetedSponsor: "0x78e4F60a08118F57b63f063bAC296cC38a4adA66";
    readonly faucetSponsor: "0x0873E89858D3B08da1B7Bd63a8846a12FfdB1356";
    readonly referenceApp: "0x8C8bd92385A2945b1C9Dc3e6E33b4b24E09c0983";
};
export declare const KNOWN_SPONSORS: readonly [{
    readonly name: "ChallengeSponsor";
    readonly address: "0xfa219F1493D5ee63cEbC266327E40F0A299D431B";
    readonly role: "Per-sender upfront quota & target/selector policy";
}, {
    readonly name: "TargetedSponsor";
    readonly address: "0x78e4F60a08118F57b63f063bAC296cC38a4adA66";
    readonly role: "Allowlisted target contract sponsor";
}, {
    readonly name: "FaucetSponsor";
    readonly address: "0x0873E89858D3B08da1B7Bd63a8846a12FfdB1356";
    readonly role: "Small per-sender daily allowance sponsor";
}];
export declare const WILLPAY_SELECTOR = "0x1e0cf379";
export declare const TX_TYPE_0X53 = 83;
export declare const TOPIC_QUOTA_RESERVED: `0x${string}`;
export declare const TOPIC_QUOTA_SPONSORED = "0x7aeb3a6fc5527c1e9210b99d13a68b8456610b8d2d24aa64cf8ae060a911f372";
export declare const TOPIC_TARGETED_SPONSORED = "0xb0cea34ae7776e233b4853d167b84e1b3c2cf280c406f3686b704fe85a9cf47b";
export declare const CHALLENGE_DECISIONS: readonly ["Approved", "Paused", "WrongChain", "SenderMismatch", "NotSingleCall", "WrongTarget", "NonZeroValue", "WrongSelector", "GasLimitTooHigh", "InsufficientBudget"];
export declare const SPONSOR_REGISTRY_ABI: readonly [{
    readonly name: "lockedBalanceOf";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [{
        readonly type: "address";
        readonly name: "sponsor";
    }];
    readonly outputs: readonly [{
        readonly type: "uint256";
    }];
}, {
    readonly name: "maxGasPriceOf";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [{
        readonly type: "address";
        readonly name: "sponsor";
    }];
    readonly outputs: readonly [{
        readonly type: "uint256";
    }];
}, {
    readonly name: "withdrawalOf";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [{
        readonly type: "address";
        readonly name: "sponsor";
    }];
    readonly outputs: readonly [{
        readonly type: "uint256";
        readonly name: "amount";
    }, {
        readonly type: "uint256";
        readonly name: "readyBlock";
    }];
}, {
    readonly name: "getWithdrawDelayBlocks";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [];
    readonly outputs: readonly [{
        readonly type: "uint256";
    }];
}];
export declare const ISPONSOR_ABI: readonly [{
    readonly name: "willPay";
    readonly type: "function";
    readonly stateMutability: "nonpayable";
    readonly inputs: readonly [{
        readonly type: "tuple";
        readonly components: readonly [{
            readonly type: "uint256";
            readonly name: "chainId";
        }, {
            readonly type: "address";
            readonly name: "sender";
        }, {
            readonly type: "uint64";
            readonly name: "nonce";
        }, {
            readonly type: "uint64";
            readonly name: "gasLimit";
        }, {
            readonly type: "uint256";
            readonly name: "maxFeePerGas";
        }, {
            readonly type: "uint256";
            readonly name: "effectivePriorityFeePerGas";
        }, {
            readonly type: "tuple[]";
            readonly components: readonly [{
                readonly type: "address";
                readonly name: "to";
            }, {
                readonly type: "uint256";
                readonly name: "value";
            }, {
                readonly type: "bytes";
                readonly name: "data";
            }];
            readonly name: "calls";
        }, {
            readonly type: "bytes";
            readonly name: "payerData";
        }];
        readonly name: "ctx";
    }];
    readonly outputs: readonly [{
        readonly type: "bool";
    }];
}];
export declare const CHALLENGE_SPONSOR_ABI: readonly [{
    readonly name: "remainingBudgetWei";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [{
        readonly type: "address";
        readonly name: "account";
    }];
    readonly outputs: readonly [{
        readonly type: "uint256";
    }];
}, {
    readonly name: "granted";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [{
        readonly type: "address";
        readonly name: "account";
    }];
    readonly outputs: readonly [{
        readonly type: "bool";
    }];
}, {
    readonly name: "paused";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [];
    readonly outputs: readonly [{
        readonly type: "bool";
    }];
}, {
    readonly name: "allowedTarget";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [];
    readonly outputs: readonly [{
        readonly type: "address";
    }];
}, {
    readonly name: "allowedSelector";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [];
    readonly outputs: readonly [{
        readonly type: "bytes4";
    }];
}, {
    readonly name: "maxGasLimitPerTx";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [];
    readonly outputs: readonly [{
        readonly type: "uint64";
    }];
}, {
    readonly name: "checkPayment";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [{
        readonly type: "tuple";
        readonly components: readonly [{
            readonly type: "uint256";
            readonly name: "chainId";
        }, {
            readonly type: "address";
            readonly name: "sender";
        }, {
            readonly type: "uint64";
            readonly name: "nonce";
        }, {
            readonly type: "uint64";
            readonly name: "gasLimit";
        }, {
            readonly type: "uint256";
            readonly name: "maxFeePerGas";
        }, {
            readonly type: "uint256";
            readonly name: "effectivePriorityFeePerGas";
        }, {
            readonly type: "tuple[]";
            readonly components: readonly [{
                readonly type: "address";
                readonly name: "to";
            }, {
                readonly type: "uint256";
                readonly name: "value";
            }, {
                readonly type: "bytes";
                readonly name: "data";
            }];
            readonly name: "calls";
        }, {
            readonly type: "bytes";
            readonly name: "payerData";
        }];
        readonly name: "ctx";
    }];
    readonly outputs: readonly [{
        readonly type: "uint8";
        readonly name: "decision";
    }, {
        readonly type: "uint256";
        readonly name: "reserveWei";
    }, {
        readonly type: "uint256";
        readonly name: "remainingWei";
    }];
}];
export declare const REFERENCE_APP_ABI: readonly [{
    readonly name: "ZeroInput";
    readonly type: "error";
    readonly inputs: readonly [];
}, {
    readonly name: "run";
    readonly type: "function";
    readonly stateMutability: "pure";
    readonly inputs: readonly [{
        readonly type: "uint256";
        readonly name: "input";
    }];
    readonly outputs: readonly [{
        readonly type: "uint256";
    }];
}, {
    readonly name: "ping";
    readonly type: "function";
    readonly stateMutability: "pure";
    readonly inputs: readonly [];
    readonly outputs: readonly [{
        readonly type: "bool";
    }];
}];
