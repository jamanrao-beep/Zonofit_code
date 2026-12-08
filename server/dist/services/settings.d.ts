export declare const getSystemSettings: () => Promise<{
    id: string;
    updatedAt: Date;
    creditPurchasePrice: number;
    creditConversionValue: number;
    initialVisitCut: number;
    cashExpiryDays: number;
    geofenceRadiusMeters: number;
    geofenceMaxAccuracyMeters: number;
    geofenceDwellMinutes: number;
    marketingAdSpendPaise: number;
    androidLatestVersionCode: number;
    androidMinVersionCode: number;
    androidLatestVersionName: string;
    androidUpdateNotes: string | null;
    referralsEnabled: boolean;
    payoutsEnabled: boolean;
    signupsEnabled: boolean;
    couponsEnabled: boolean;
}>;
//# sourceMappingURL=settings.d.ts.map