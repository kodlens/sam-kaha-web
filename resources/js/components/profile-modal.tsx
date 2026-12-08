import React, { useEffect } from 'react';
import { useForm } from '@inertiajs/react';
import { Button, Input, Modal, Select, Tag, message } from 'antd';
import { LockOutlined, PhoneOutlined, UserOutlined } from '@ant-design/icons';
import type { User } from '@/types';

interface ProfileModalProps {
    open: boolean;
    onClose: () => void;
    user?: User;
}

const splitName = (user?: User) => {
    const fname = (user?.fname ?? '').trim();
    const lname = (user?.lname ?? '').trim();
    if (fname || lname) {
        return { fname, mname: (user?.mname ?? '').trim(), lname };
    }
    // Fallback for older accounts that only have a single "name" value.
    const parts = (user?.name ?? '').trim().split(/\s+/).filter(Boolean);
    if (parts.length <= 1) return { fname: parts[0] ?? '', mname: '', lname: '' };
    return { fname: parts.slice(0, -1).join(' '), mname: '', lname: parts[parts.length - 1] };
};

export default function ProfileModal({ open, onClose, user }: ProfileModalProps) {
    const { data, setData, put, processing, errors, clearErrors } = useForm({
        fname: '',
        mname: '',
        lname: '',
        sex: '' as '' | 'male' | 'female',
        phone: '',
    });

    // Load the latest account details every time the modal opens.
    useEffect(() => {
        if (!open) return;
        const names = splitName(user);
        setData({
            fname: names.fname,
            mname: names.mname,
            lname: names.lname,
            sex: user?.sex === 'male' || user?.sex === 'female' ? user.sex : '',
            phone: user?.phone ?? '',
        });
        clearErrors();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        put('/account/profile', {
            preserveScroll: true,
            // Keep the POS cart and other on-screen state intact.
            preserveState: true,
            onSuccess: () => {
                message.success('Your profile has been updated successfully.');
                onClose();
            },
        });
    };

    const fieldError = (msg?: string) =>
        msg ? <p className="m-0 mt-1 text-xs text-red-600">{msg}</p> : null;

    return (
        <Modal
            open={open}
            onCancel={onClose}
            footer={null}
            width={460}
            destroyOnHidden
            title={
                <div className="flex items-center gap-2 text-base font-bold text-slate-900">
                    <UserOutlined className="text-emerald-600" />
                    <span>My Profile</span>
                </div>
            }
        >
            <form onSubmit={handleSubmit} className="mt-3 space-y-3.5">
                {/* Username (read-only) */}
                <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                        Username / Login Email
                    </label>
                    <Input
                        prefix={<LockOutlined className="text-slate-400" />}
                        value={user?.email ?? ''}
                        disabled
                    />
                    <p className="m-0 mt-1 text-[11px] text-slate-500">
                        Only an administrator can change your username.
                    </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                        <label className="mb-1 block text-xs font-bold text-slate-700">
                            First Name <span className="text-red-500">*</span>
                        </label>
                        <Input
                            value={data.fname}
                            onChange={(e) => setData('fname', e.target.value)}
                            status={errors.fname ? 'error' : ''}
                            maxLength={100}
                            required
                        />
                        {fieldError(errors.fname)}
                    </div>
                    <div>
                        <label className="mb-1 block text-xs font-bold text-slate-700">
                            Middle Name
                        </label>
                        <Input
                            value={data.mname}
                            onChange={(e) => setData('mname', e.target.value)}
                            status={errors.mname ? 'error' : ''}
                            maxLength={100}
                        />
                        {fieldError(errors.mname)}
                    </div>
                </div>

                <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                        Last Name <span className="text-red-500">*</span>
                    </label>
                    <Input
                        value={data.lname}
                        onChange={(e) => setData('lname', e.target.value)}
                        status={errors.lname ? 'error' : ''}
                        maxLength={100}
                        required
                    />
                    {fieldError(errors.lname)}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                        <label className="mb-1 block text-xs font-bold text-slate-700">Sex</label>
                        <Select
                            className="w-full"
                            value={data.sex || undefined}
                            placeholder="Select"
                            allowClear
                            onChange={(val) => setData('sex', (val ?? '') as '' | 'male' | 'female')}
                            options={[
                                { value: 'male', label: 'Male' },
                                { value: 'female', label: 'Female' },
                            ]}
                            status={errors.sex ? 'error' : ''}
                        />
                        {fieldError(errors.sex)}
                    </div>
                    <div>
                        <label className="mb-1 block text-xs font-bold text-slate-700">Phone</label>
                        <Input
                            prefix={<PhoneOutlined className="text-slate-400" />}
                            value={data.phone}
                            onChange={(e) => setData('phone', e.target.value)}
                            status={errors.phone ? 'error' : ''}
                            maxLength={30}
                        />
                        {fieldError(errors.phone)}
                    </div>
                </div>

                <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                    <span>Role:</span>
                    <Tag color={user?.role === 'admin' ? 'geekblue' : 'cyan'} className="m-0 text-[10px] font-bold uppercase">
                        {user?.role ?? 'cashier'}
                    </Tag>
                    <span className="ml-1">(managed by administrator)</span>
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
                        Save Profile
                    </Button>
                </div>
            </form>
        </Modal>
    );
}
