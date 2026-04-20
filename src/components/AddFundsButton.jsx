import React, { useState } from 'react';
import { Button, Link, Box } from '@mui/material';
import { alpha } from '@mui/material/styles';
import { AccountBalanceWallet as WalletIcon } from '@mui/icons-material';
import { useWeb3ModalAccount, useWeb3ModalProvider } from '@web3modal/ethers/react';
import OnrampDialog from './OnrampDialog';

const AddFundsButton = ({ variant = 'prominent', label, onSuccess, sx }) => {
    const [open, setOpen] = useState(false);
    const { address, chainId } = useWeb3ModalAccount();
    const { walletProvider } = useWeb3ModalProvider();

    const handleClick = (e) => {
        e?.preventDefault?.();
        e?.stopPropagation?.();
        setOpen(true);
    };

    const renderTrigger = () => {
        if (variant === 'link') {
            return (
                <Link
                    component="button"
                    type="button"
                    onClick={handleClick}
                    underline="hover"
                    sx={{
                        color: '#F4C2C2',
                        fontWeight: 600,
                        fontSize: 13,
                        cursor: 'pointer',
                        ...sx
                    }}
                >
                    {label || 'Add funds'}
                </Link>
            );
        }
        return (
            <Button
                variant="outlined"
                startIcon={<WalletIcon />}
                onClick={handleClick}
                sx={{
                    borderRadius: 3,
                    height: 44,
                    px: 2.5,
                    fontWeight: 'bold',
                    textTransform: 'none',
                    bgcolor: alpha('#F4C2C2', 0.15),
                    border: `1px solid ${alpha('#F4C2C2', 0.4)}`,
                    color: '#F4C2C2',
                    '&:hover': {
                        bgcolor: alpha('#F4C2C2', 0.25),
                        border: `1px solid ${alpha('#F4C2C2', 0.6)}`
                    },
                    ...sx
                }}
            >
                {label || 'Add funds'}
            </Button>
        );
    };

    return (
        <Box component="span" sx={{ display: 'inline-flex' }}>
            {renderTrigger()}
            <OnrampDialog
                open={open}
                onClose={() => setOpen(false)}
                address={address}
                walletProvider={walletProvider}
                chainId={chainId}
                onSuccess={onSuccess}
            />
        </Box>
    );
};

export default AddFundsButton;
