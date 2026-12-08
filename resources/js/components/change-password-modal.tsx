import React, { useEffect } from 'react';
import { useForm } from '@inertiajs/react';
import { Button, Input, Modal, message } from 'antd';
import { KeyOutlined, LockOutlined } from '@ant-design/icons';

interface ChangePasswordModalProps {
    open: boolean;
    onClose: () => void;
}

export default function ChangePasswordModal({
    open,
    onClose,
}: ChangePasswordModalProps) {
    const {
        data,
        setData,
        put,
        processing,
        errors,
        reset,
        clearErrors,
        setError,
    } = useForm({
        current_password: '',
        password: '',
        password_confirmation: '',
    });

    useEffect(() => {
        if (!open) {
            reset();
            clearErrors();
        }
    }, [open, reset, clearErrors]);

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        clearErrors();

        if (data.password.length < 4) {
            setError('password', 'New password must be at least 4 characters.');
            return;
        }

        if (data.password !== data.password_confirmation) {
            setError(
                'password_confirmation',
                'New password confirmation does not match.',
            );
            return;
        }

        put('/account/password', {
            preserveScroll: true,
            onSuccess: () => {
                message.success('Your password has been updated successfully.');
                reset();
                onClose();
            },
        });
    };

    return (
        <Modal
            open={open}
            onCancel={onClose}
            footer={null}
            width={420}
            destroyOnHidden
            title={
                <div className="flex items-center gap-2 text-base font-bold text-slate-900">
                    <KeyOutlined className="text-emerald-600" />
                    <span>Change Account Password</span>
                </div>
            }
        >
            <form onSubmit={handleSubmit} className="mt-3 space-y-4">
                <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                        Current Password <span className="text-red-500">*</span>
                    </label>
                    <Input.Password
                        prefix={<LockOutlined className="text-slate-400" />}
                        placeholder="Enter your current password"
                        value={data.current_password}
                        onChange={(e) =>
                            setData('current_password', e.target.value)
                        }
                        status={errors.current_password ? 'error' : ''}
                        autoComplete="current-password"
                        required
                    />
                    {errors.current_password && (
                        <p className="m-0 mt-1 text-xs text-red-600">
                            {errors.current_password}
                        </p>
                    )}
                </div>

                <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                        New Password <span className="text-red-500">*</span>
                    </label>
                    <Input.Password
                        prefix={<LockOutlined className="text-slate-400" />}
                        placeholder="Minimum 4 characters"
                        value={data.password}
                        onChange={(e) => setData('password', e.target.value)}
                        status={errors.password ? 'error' : ''}
                        autoComplete="new-password"
                        required
                    />
                    {errors.password ? (
                        <p className="m-0 mt-1 text-xs text-red-600">
                            {errors.password}
                        </p>
                    ) : (
                        <p className="m-0 mt-1 text-[11px] text-slate-500">
                            At least 4 characters (no special complexity
                            required).
                        </p>
                    )}
                </div>

                <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                        Confirm New Password{' '}
                        <span className="text-red-500">*</span>
                    </label>
                    <Input.Password
                        prefix={<LockOutlined className="text-slate-400" />}
                        placeholder="Re-enter your new password"
                        value={data.password_confirmation}
                        onChange={(e) =>
                            setData('password_confirmation', e.target.value)
                        }
                        status={errors.password_confirmation ? 'error' : ''}
                        autoComplete="new-password"
                        required
                    />
                    {errors.password_confirmation && (
                        <p className="m-0 mt-1 text-xs text-red-600">
                            {errors.password_confirmation}
                        </p>
                    )}
                </div>

                <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3">
                    <Button onClick={onClose} disabled={processing}>
                        Cancel
                    </Button>
                    <Button
                        type="primary"
                        htmlType="submit"
                        loading={processing}
                        className="bg-emerald-600 font-bold hover:bg-emerald-500"
                    >
                        Update Password
                    </Button>
                </div>
            </form>
        </Modal>
    );
}
