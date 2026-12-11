import React from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Home, ClipboardList, CalendarCheck, Wallet, User, LogOut, ArrowLeft, Bell } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../services/api';
import { LanguageSwitch } from '../components/common/LanguageSwitch';
import kottravaiLogo from '../assets/kottravai-logo.png';

export const ARTISAN_LABELS = {
  en: {
    brand: 'Kottrav.ai Artisan',
    home: 'Home',
    tasks: 'Tasks',
    attendance: 'Attendance',
    earnings: 'Earnings',
    profile: 'Profile',
    todaysTasks: "Today's Tasks",
    assignedQty: 'Assigned Qty',
    completedQty: 'Completed Qty',
    pendingQty: 'Pending Qty',
    rating: 'Performance Rating',
    monthlyEarnings: 'Monthly Earnings',
    checkIn: 'Check In Now',
    checkOut: 'Check Out',
    checkedIn: 'Checked In Today',
    checkedOut: 'Shift Completed',
    acceptWork: 'Accept Assignment',
    updateProgress: 'Update Progress',
    submitVerification: 'Submit for Verification',
    approvedUnits: 'Approved Units',
    ratePerUnit: 'Rate / Unit',
    totalEarned: 'Total Paid',
    pendingPay: 'Pending Payout',
    raiseQuery: 'Submit Work Query',
    notifications: 'Notifications',
  },
  ta: {
    brand: 'கொற்றவ் கைவினைஞர்',
    home: 'முகப்பு',
    tasks: 'பணிகள்',
    attendance: 'வருகை',
    earnings: 'வருமானம்',
    profile: 'சுயவிவரம்',
    todaysTasks: 'இன்றைய பணிகள்',
    assignedQty: 'ஒதுக்கப்பட்ட அளவு',
    completedQty: 'முடிந்த அளவு',
    pendingQty: 'மீதமுள்ள அளவு',
    rating: 'திறன் மதிப்பீடு',
    monthlyEarnings: 'மாத வருமானம்',
    checkIn: 'வருகை பதிவு செய்',
    checkOut: 'வெளியேறு பதிவு',
    checkedIn: 'இன்று வருகை பதிவு செய்யப்பட்டது',
    checkedOut: 'பணி நேரம் முடிந்தது',
    acceptWork: 'பணியை ஏற்றுக்கொள்',
    updateProgress: 'முன்னேற்றத்தை புதுப்பி',
    submitVerification: 'சரிபார்ப்பிற்கு அனுப்பு',
    approvedUnits: 'அங்கீகரிக்கப்பட்ட அலகுகள்',
    ratePerUnit: 'அலகு கட்டணம்',
    totalEarned: 'மொத்த ஊதியம்',
    pendingPay: 'நிலுவைத் தொகை',
    raiseQuery: 'பணி கேள்வி அனுப்பு',
    notifications: 'அறிவிப்புகள்',
  },
};

export const ArtisanLayout: React.FC = () => {
  const { user, organization, logout } = useAuth();
  const navigate = useNavigate();
  const lang = user?.languagePreference || 'en';
  const t = ARTISAN_LABELS[lang];

  const { data: notifData } = useQuery({
    queryKey: ['artisan-notifications-badge', user?.id],
    queryFn: () => apiFetch<{ unreadCount: number }>('/notifications'),
    enabled: Boolean(user),
    refetchInterval: 5000,
  });

  const navItems = [
    { to: '/artisan/home', label: t.home, icon: <Home className="h-5 w-5" /> },
    { to: '/artisan/tasks', label: t.tasks, icon: <ClipboardList className="h-5 w-5" /> },
    { to: '/artisan/attendance', label: t.attendance, icon: <CalendarCheck className="h-5 w-5" /> },
    { to: '/artisan/earnings', label: t.earnings, icon: <Wallet className="h-5 w-5" /> },
    { to: '/artisan/profile', label: t.profile, icon: <User className="h-5 w-5" /> },
  ];

  return (
    <div className="min-h-screen bg-[#FAF7F2] pb-20">
      <div className="h-1 w-full bg-[#8E2485]" />
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[#EAE1E8] bg-white px-4 py-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              if (window.history.state && window.history.state.idx > 0) {
                navigate(-1);
              } else {
                navigate('/artisan/home');
              }
            }}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-[#DED3DC] bg-white px-2 text-xs font-medium text-[#3A2D39] shadow-[0_1px_1px_rgba(42,31,41,0.03)] hover:bg-[#FAF7F2]"
            title="Back"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{lang === 'ta' ? 'பின்செல்' : 'Back'}</span>
          </button>
          <div className="flex flex-col">
            <img
              src={kottravaiLogo}
              alt={t.brand}
              className="h-6 w-auto object-contain object-left"
            />
            <p className="text-[11px] text-[#746773]">
              {organization?.name || (lang === 'ta' ? 'கைவினைஞர் தளம்' : 'Artisan Portal')}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <LanguageSwitch />
          <Link
            to="/artisan/notifications"
            aria-label={t.notifications}
            title={t.notifications}
            className="relative rounded-md border border-[#DED3DC] bg-white p-1.5 text-[#3A2D39] shadow-[0_1px_1px_rgba(42,31,41,0.03)] hover:bg-[#FAF7F2]"
          >
            <Bell className="h-4 w-4" />
            {(notifData?.unreadCount || 0) > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#C94D4D] px-1 text-[10px] font-bold text-white">
                {notifData?.unreadCount}
              </span>
            )}
          </Link>
          <button
            onClick={() => {
              logout();
              navigate('/login');
            }}
            title={lang === 'ta' ? 'வெளியேறு' : 'Sign out'}
            className="rounded-md border border-[#DED3DC] p-1.5 text-[#746773] hover:text-[#C94D4D]"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-2xl p-4">
        <Outlet />
      </main>

      <nav className="fixed bottom-0 left-0 right-0 z-40 border-t border-[#EAE1E8] bg-white">
        <div className="mx-auto flex max-w-2xl items-center justify-around">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex flex-1 flex-col items-center gap-1 py-2.5 text-[11px] font-medium ${
                  isActive ? 'text-[#8E2485]' : 'text-[#746773]'
                }`
              }
            >
              {item.icon}
              <span>{item.label}</span>
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
};
