export type UserRole =
  | 'super_admin'
  | 'owner'
  | 'manager'
  | 'cluster_head'
  | 'supervisor'
  | 'artisan';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  organizationId: string | null;
  artisanId: string | null;
  assignedClusters?: string[];
  languagePreference: 'en' | 'ta';
}

export interface Organization {
  _id: string;
  name: string;
  organizationType: string;
  manufacturingCategory: string;
  location: string;
  contactEmail: string;
  contactPhone: string;
  artisanCountEstimate: number;
  productsManufactured: string[];
  status: 'pending' | 'approved' | 'suspended';
  subscriptionTier: 'starter' | 'growth' | 'enterprise';
  clusters: string[];
  settings?: {
    currency: string;
    defaultLanguage: 'en' | 'ta';
    qualityThresholdPercent: number;
    allowShortageOverride: boolean;
  };
}

export interface AllocationCandidate {
  artisanId: string;
  artisanCode: string;
  name: string;
  clusterName: string;
  location: string;
  rating: number;
  isProvisional: boolean;
  maxCapacity: number;
  committedLoad: number;
  availableCapacity: number;
  matchedSkills: string[];
  allocationWeight: number;
  recommendedQuantity: number;
  allocationPercentage: number;
  isManualOverride: boolean;
  locked: boolean;
}
