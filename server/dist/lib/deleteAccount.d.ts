export interface DeleteAccountCheckInput {
    targetUserId: string;
    targetRole: string;
    requesterId: string;
    requesterRole: string;
    ownedGymsCount: number;
}
export type DeleteAccountDecision = {
    ok: true;
} | {
    ok: false;
    status: number;
    error: string;
    message: string;
};
export declare function canDeleteUserAccount(input: DeleteAccountCheckInput): DeleteAccountDecision;
export interface DeletedUserSummary {
    id: string;
    name: string;
    email: string;
    phone: string | null;
    systemRole: string;
}
export declare class DeleteAccountError extends Error {
    status: number;
    code: string;
    constructor(status: number, code: string, message: string);
}
export declare function deleteUserAccount(params: {
    targetUserId: string;
    requesterId: string;
    requesterRole: string;
}): Promise<DeletedUserSummary>;
//# sourceMappingURL=deleteAccount.d.ts.map