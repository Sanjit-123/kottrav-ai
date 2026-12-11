import { useAuth } from '../context/AuthContext';

export const TA_PHRASES: Record<string, string> = {
  // Brand & Topbar
  'Rural Manufacturing ERP': 'கிராமப்புற உற்பத்தி ERP',
  'Kottrav.ai Platform Administration': 'கொற்றவ்.AI தள நிர்வாகம்',
  Back: 'பின்செல்',
  '+ New Order': '+ புதிய ஆர்டர்',
  'Exit Tenant View': 'நிறுவன பார்வையை மூடு',
  'Sign out': 'வெளியேறு',
  'Platform Super Admin': 'தள சூப்பர் நிர்வாகி',

  // Roles
  owner: 'உரிமையாளர்',
  super_admin: 'சூப்பர் நிர்வாகி',
  supervisor: 'மேற்பார்வையாளர்',
  cluster_head: 'தொகுப்புத் தலைவர்',
  manager: 'மேலாளர்',
  artisan: 'கைவினைஞர்',

  // Sidebar Navigation
  Dashboard: 'முகப்பு பலகை',
  'Owner BI & AI Chat': 'உரிமையாளர் BI & AI அரட்டை',
  'Workforce & Cluster BI': 'பணியாளர் & தொகுப்பு BI',
  'Orders & Customers': 'ஆர்டர்கள் & வாடிக்கையாளர்கள்',
  'Order Overview': 'ஆர்டர் சுருக்கம்',
  'Individual Orders': 'தனிப்பட்ட ஆர்டர்கள்',
  'Bulk Orders': 'மொத்த (B2B) ஆர்டர்கள்',
  'Enterprise Clients': 'நிறுவன வாடிக்கையாளர்கள்',
  Quotations: 'விலைமதிப்பீடுகள்',
  'Inventory & Procurement': 'சரக்கு & கொள்முதல்',
  'Raw Materials & Stock': 'மூலப்பொருட்கள் & இருப்பு',
  'Products & BOMs': 'தயாரிப்புகள் & BOM',
  'Purchase Requests': 'கொள்முதல் கோரிக்கைகள்',
  Suppliers: 'விநியோகஸ்தர்கள்',
  'Production Management': 'உற்பத்தி மேலாண்மை',
  'Production Overview': 'உற்பத்தி சுருக்கம்',
  'Production Planning': 'உற்பத்தி திட்டமிடல்',
  'Bulk Order Allocation': 'மொத்த ஆர்டர் ஒதுக்கீடு',
  'Batch Management': 'தொகுதி மேலாண்மை',
  'Production Tracking': 'உற்பத்தி கண்காணிப்பு',
  'Quality Control': 'தரக் கட்டுப்பாடு',
  'Workforce Management': 'தொழிலாளர் மேலாண்மை',
  'Artisan Directory': 'கைவினைஞர் பட்டியல்',
  'Skill Management': 'திறன் மேலாண்மை',
  Attendance: 'வருகை பதிவு',
  Finance: 'நிதி மேலாண்மை',
  'Logistics & Delivery': 'விநியோகம் & சரக்கு அனுப்புதல்',
  'AI Operations Centre': 'AI செயல்பாட்டு மையம்',
  'Analytics & Reports': 'பகுப்பாய்வு & அறிக்கைகள்',
  Notifications: 'அறிவிப்புகள்',
  Settings: 'அமைப்புகள்',

  // Dashboard & Quick Actions
  'Operations Dashboard': 'செயல்பாட்டு முகப்பு பலகை',
  'Live manufacturing overview across orders, inventory, artisan clusters, and finance.':
    'ஆர்டர்கள், சரக்கு, கைவினைஞர் தொகுப்புகள் மற்றும் நிதியின் நேரடி உற்பத்தி சுருக்கம்.',
  'Create Order': 'ஆர்டர் உருவாக்கு',
  'Create Bulk Order': 'மொத்த ஆர்டர் உருவாக்கு',
  'Register Artisan': 'கைவினைஞர் பதிவு',
  'Add Inventory': 'சரக்கு சேர்',
  'Bulk Allocation': 'மொத்த ஒதுக்கீடு',
  'Total Orders': 'மொத்த ஆர்டர்கள்',
  'Active Production Batches': 'செயலில் உள்ள உற்பத்தி தொகுதிகள்',
  'Completed Orders': 'முடிந்த ஆர்டர்கள்',
  'Registered Artisans': 'பதிவு செய்யப்பட்ட கைவினைஞர்கள்',
  'Active Orders': 'செயலில் உள்ள ஆர்டர்கள்',
  'Pending Orders': 'நிலுவையில் உள்ள ஆர்டர்கள்',
  'Total Revenue': 'மொத்த வருவாய்',
  'Pending Payments': 'நிலுவை கொடுப்பனவுகள்',
  'Order Analytics — Monthly Trends': 'ஆர்டர் பகுப்பாய்வு — மாதாந்திர போக்கு',
  'Individual vs Enterprise Bulk order volume': 'தனிப்பட்ட vs நிறுவன மொத்த ஆர்டர் அளவு',
  'Order Status Distribution': 'ஆர்டர் நிலை விநியோகம்',
  'Production & Deadlines': 'உற்பத்தி & காலக்கெடு',
  'Upcoming order delivery schedules': 'வரவிருக்கும் ஆர்டர் விநியோக அட்டவணை',
  'Inventory Alerts': 'சரக்கு எச்சரிக்கைகள்',
  'Low stock & out-of-stock materials': 'குறைந்த & இல்லாத மூலப்பொருள் இருப்பு',
  'Artisan Cluster Overview': 'கைவினைஞர் தொகுப்பு சுருக்கம்',
  'Capacity and verified rating metrics': 'திறன் மற்றும் சரிபார்க்கப்பட்ட மதிப்பீட்டு விவரம்',
  'AI Intelligence Insights': 'AI நுண்ணறிவு பரிந்துரைகள்',
  'Recent ERP Activities': 'சமீபத்திய ERP செயல்பாடுகள்',

  // Orders & Common Table Headers
  'All Manufacturing Orders': 'அனைத்து உற்பத்தி ஆர்டர்கள்',
  'Enterprise Bulk Orders': 'நிறுவன மொத்த (B2B) ஆர்டர்கள்',
  'Individual Customer Orders': 'தனிப்பட்ட வாடிக்கையாளர் ஆர்டர்கள்',
  'Track individual and enterprise bulk orders from confirmation to final settlement.':
    'உறுதிப்படுத்தல் முதல் இறுதி கட்டணம் வரை தனிப்பட்ட மற்றும் மொத்த ஆர்டர்களைக் கண்காணிக்கவும்.',
  'Order ID': 'ஆர்டர் எண்',
  Customer: 'வாடிக்கையாளர்',
  Product: 'தயாரிப்பு',
  'Quantity & Progress': 'அளவு & முன்னேற்றம்',
  Value: 'மதிப்பு',
  Materials: 'மூலப்பொருட்கள்',
  Status: 'நிலை',
  '+ Create Order': '+ ஆர்டர் உருவாக்கு',
  'All Statuses': 'அனைத்து நிலைகள்',
  'Search...': 'தேடு...',
  'No records found': 'பதிவுகள் எதுவும் இல்லை',
  'No notifications yet.': 'இதுவரை அறிவிப்புகள் எதுவும் இல்லை.',

  // Notifications
  'Real-time operational alerts for orders, inventory, quality, payments, and shipments.':
    'ஆர்டர்கள், சரக்கு, தரம், கட்டணம் மற்றும் அனுப்புதலுக்கான நேரடி அறிவிப்புகள்.',
  'Mark All Read': 'அனைத்தையும் படித்ததாக குறி',
  'Mark read': 'படித்ததாக குறி',
  'All notifications marked as read': 'அனைத்து அறிவிப்புகளும் படித்ததாக குறிக்கப்பட்டது',

  // Workforce & Cluster Head Analytics
  'Workforce & Cluster Head Analytics Dashboard': 'பணியாளர் & தொகுப்புத் தலைவர் பகுப்பாய்வு பலகை',
  'Artisan Performance Scoreboard': 'கைவினைஞர் செயல்திறன் மதிப்பெண் அட்டவணை',
  'Pending Work & Deadline Monitoring': 'நிலுவை பணிகள் & காலக்கெடு கண்காணிப்பு',
  'Track On Track, Approaching Deadline, Delayed, Awaiting Verification, Rework Required, and Unassigned Quantities':
    'சரியான நேரம், கெடு நெருங்கும், காலதாமதம், சரிபார்ப்பு காத்திருப்பு, மீள்வேலை மற்றும் ஒதுக்கப்படாத அளவுகளை கண்காணிக்கவும்',
  'Send AI Task Reminders': 'AI பணி நினைவூட்டல்களை அனுப்பு',
  Remind: 'நினைவூட்டு',
  'Verify / Log Delay': 'சரிபார் / தாமதம் பதிவு செய்',
  'Total Artisans': 'மொத்த கைவினைஞர்கள்',
  'Active Artisans': 'செயலில் உள்ள கைவினைஞர்கள்',
  'Assigned Work': 'ஒதுக்கப்பட்ட வேலை',
  'Completed Work': 'முடிந்த வேலை',
  'Pending Work': 'நிலுவை வேலை',
  'Delayed Work': 'தாமதமான வேலை',
  'Avg Artisan Rating': 'சராசரி கைவினைஞர் மதிப்பீடு',
  'Quality Pass Rate': 'தர தேர்ச்சி விகிதம்',
  'Batch / Order': 'தொகுதி / ஆர்டர்',
  Artisan: 'கைவினைஞர்',
  'Done / Alloc (Pending)': 'முடிந்தது / ஒதுக்கீடு (மீதம்)',
  Deadline: 'காலக்கெடு',
  'Status Indicator': 'நிலை காட்டி',
  'Cluster Action': 'தொகுப்பு செயல்',

  // Owner BI & Other ERP Modules
  'AI Business Intelligence Assistant': 'AI வணிக நுண்ணறிவு உதவியாளர்',
  'Raw Materials': 'மூலப்பொருட்கள்',
  'Products Catalog': 'தயாரிப்பு பட்டியல்',
  'Purchase Orders': 'கொள்முதல் ஆர்டர்கள்',
  'Quality Inspections': 'தர ஆய்வுகள்',
  'Financial Management': 'நிதி மேலாண்மை',
  'Logistics & Shipments': 'விநியோகம் & அனுப்புதல்கள்',
  'Rating-Based Bulk Order Allocation': 'மதிப்பீட்டு அடிப்படையிலான மொத்த ஆர்டர் ஒதுக்கீடு',

  // Common States & Badges
  'Loading data...': 'தரவு ஏற்றப்படுகிறது...',
  'Loading orders...': 'ஆர்டர்கள் ஏற்றப்படுகின்றன...',
  'Loading organization ERP telemetry...': 'நிறுவன ERP தரவு ஏற்றப்படுகிறது...',
  'Loading Cluster Workforce Intelligence...': 'தொகுப்பு பணியாளர் தரவு ஏற்றப்படுகிறது...',
  Retry: 'மீண்டும் முயற்சி செய்',
  Previous: 'முந்தையது',
  Next: 'அடுத்தது',
  Cancel: 'ரத்து செய்',
  Save: 'சேமி',

  // Status Labels
  approved: 'அங்கீகரிக்கப்பட்டது',
  completed: 'முடிந்தது',
  delivered: 'வழங்கப்பட்டது',
  paid: 'செலுத்தப்பட்டது',
  passed: 'தேர்ச்சி',
  reserved: 'ஒதுக்கப்பட்டது',
  available: 'கிடைக்கிறது',
  active: 'செயலில்',
  sufficient: 'போதுமானது',
  verified: 'சரிபார்க்கப்பட்டது',
  confirmed: 'உறுதிசெய்யப்பட்டது',
  in_production: 'உற்பத்தியில்',
  in_progress: 'செயல்பாட்டில்',
  dispatched: 'அனுப்பப்பட்டது',
  in_transit: 'பயணத்தில்',
  ready_for_dispatch: 'அனுப்பத் தயார்',
  allocated: 'ஒதுக்கப்பட்டது',
  converted: 'மாற்றப்பட்டது',
  draft: 'வரைவு',
  pending: 'நிலுவையில்',
  awaiting_materials: 'பொருட்கள் காத்திருப்பு',
  quality_check: 'தர சோதனை',
  pending_verification: 'சரிபார்ப்பு காத்திருப்பு',
  partially_delivered: 'பகுதி வழங்கப்பட்டது',
  partially_paid: 'பகுதி செலுத்தப்பட்டது',
  advance_paid: 'முன்பணம் செலுத்தப்பட்டது',
  partial: 'பகுதி',
  partial_rework: 'பகுதி மீள்வேலை',
  rework_required: 'மீள்வேலை தேவை',
  busy: 'பணியில்',
  shortage_approved: 'பற்றாக்குறை ஒப்புதல்',
  shortage: 'பற்றாக்குறை',
  rejected: 'நிராகரிக்கப்பட்டது',
  failed: 'தோல்வி',
  cancelled: 'ரத்து',
  suspended: 'இடைநிறுத்தம்',
  unavailable: 'கிடைக்கவில்லை',
  unpaid: 'செலுத்தப்படாதது',
  Delayed: 'தாமதம்',
  'Approaching Deadline': 'கெடு நெருங்குகிறது',
  'Awaiting Verification': 'சரிபார்ப்பு காத்திருப்பு',
  'Rework Required': 'மீள்வேலை தேவை',
  'On Track': 'சரியான நேரம்',
  Completed: 'முடிந்தது',
  Storefront: 'இணையதளம்',
};

const LOWER_LOOKUP = new Map<string, string>(
  Object.entries(TA_PHRASES).map(([k, v]) => [k.toLowerCase(), v])
);

export function translatePhrase(text: string | undefined | null, lang: 'en' | 'ta'): string {
  if (!text) return '';
  if (lang !== 'ta') return text;
  const direct = TA_PHRASES[text];
  if (direct) return direct;
  const byLower = LOWER_LOOKUP.get(text.trim().toLowerCase());
  return byLower || text;
}

export function useLanguage() {
  const { user, preferredLanguage, setLanguage } = useAuth();
  const lang: 'en' | 'ta' = user?.languagePreference || preferredLanguage || 'en';
  const isTa = lang === 'ta';

  const t = (text: string, taOverride?: string) => {
    if (!isTa) return text;
    if (taOverride) return taOverride;
    return translatePhrase(text, 'ta');
  };

  return { lang, isTa, setLanguage, t };
}
