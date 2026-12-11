import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { apiFetch } from '../../services/api';
import { Button } from '../../components/ui/Button';
import { Card, CardBody } from '../../components/ui/Card';
import { LanguageSwitch } from '../../components/common/LanguageSwitch';
import kottravaiLogo from '../../assets/kottravai-logo.png';

function getHomePath(role: string) {
  if (role === 'super_admin') return '/super-admin';
  if (role === 'artisan') return '/artisan/home';
  if (['cluster_head', 'manager', 'supervisor'].includes(role)) return '/workforce-analytics';
  return '/dashboard';
}

export const LoginPage: React.FC = () => {
  const { login, loginWithOtp, preferredLanguage } = useAuth();
  const isTa = preferredLanguage === 'ta';
  const { notify } = useToast();
  const navigate = useNavigate();

  const [mode, setMode] = useState<'email' | 'phone'>('email');
  const [email, setEmail] = useState('owner@kavericrafts.in');
  const [password, setPassword] = useState('Demo@123');
  const [phone, setPhone] = useState('+919840111222');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const u = await login(email, password);
      notify(isTa ? `நல்வரவு, ${u.name}` : `Welcome back, ${u.name}`);
      navigate(getHomePath(u.role));
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRequestOtp = async () => {
    setBusy(true);
    try {
      const res = await apiFetch<{ demoOtp: string }>('/auth/otp/request', {
        method: 'POST',
        body: JSON.stringify({ phone }),
      });
      setOtpSent(res.demoOtp);
      setOtp(res.demoOtp);
      notify(`OTP sent (MVP demo code: ${res.demoOtp})`);
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleOtpLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const u = await loginWithOtp(phone, otp);
      notify(isTa ? `${u.name} உள்நுழைந்தார்` : `Signed in as ${u.name}`);
      navigate(getHomePath(u.role));
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const quickFill = (demoEmail: string) => {
    setMode('email');
    setEmail(demoEmail);
    setPassword('Demo@123');
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FAF7F2] p-4">
      <div className="w-full max-w-md space-y-5">
        <div className="text-center">
          <div className="mb-3 flex justify-center">
            <LanguageSwitch />
          </div>
          <img
            src={kottravaiLogo}
            alt="Kottrav.ai"
            className="mx-auto h-10 w-auto object-contain mix-blend-multiply"
          />
          <p className="font-serif-brand mt-2 text-base font-semibold text-[#2A1F29]">
            {isTa
              ? 'கிராமப்புற உற்பத்தி மற்றும் கைவினைஞர் மேலாண்மை'
              : 'Handcrafted with Purpose • Rural Manufacturing ERP'}
          </p>
        </div>

        <Card className="border-t-[3px] border-t-[#8E2485]">
          <CardBody className="space-y-4">
            <div className="grid grid-cols-2 rounded-lg border border-[#EAE1E8] bg-[#FAF7F2] p-1 text-xs font-medium">
              <button
                type="button"
                onClick={() => setMode('email')}
                className={`rounded-md py-1.5 ${
                  mode === 'email' ? 'bg-white text-[#8E2485] shadow-sm' : 'text-[#746773]'
                }`}
              >
                {isTa ? 'மின்னஞ்சல் & கடவுச்சொல்' : 'Email & Password'}
              </button>
              <button
                type="button"
                onClick={() => setMode('phone')}
                className={`rounded-md py-1.5 ${
                  mode === 'phone' ? 'bg-white text-[#8E2485] shadow-sm' : 'text-[#746773]'
                }`}
              >
                {isTa ? 'தொலைபேசி OTP' : 'Phone OTP'}
              </button>
            </div>

            {mode === 'email' ? (
              <form onSubmit={handleEmailLogin} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-[#2A1F29]">
                    {isTa ? 'மின்னஞ்சல்' : 'Email'}
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm focus:border-[#8E2485] focus:outline-none"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-medium text-[#2A1F29]">
                      {isTa ? 'கடவுச்சொல்' : 'Password'}
                    </label>
                    <Link to="/forgot-password" className="text-xs text-[#8E2485] hover:underline">
                      {isTa ? 'கடவுச்சொல் மறந்ததா?' : 'Forgot password?'}
                    </Link>
                  </div>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm focus:border-[#8E2485] focus:outline-none"
                  />
                </div>
                <Button type="submit" className="w-full" disabled={busy}>
                  {busy ? (isTa ? 'உள்நுழைகிறது...' : 'Signing in...') : isTa ? 'உள்நுழைக' : 'Sign In'}
                </Button>
              </form>
            ) : (
              <form onSubmit={handleOtpLogin} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-[#2A1F29]">Phone Number</label>
                  <div className="mt-1 flex gap-2">
                    <input
                      type="text"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="flex-1 rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm focus:border-[#8E2485] focus:outline-none"
                    />
                    <Button type="button" variant="outline" size="sm" onClick={handleRequestOtp} disabled={busy}>
                      Send OTP
                    </Button>
                  </div>
                </div>
                {otpSent && (
                  <p className="rounded-md bg-[#F7EDF6] px-3 py-1.5 text-xs text-[#8E2485]">
                    Demo OTP generated: <strong>{otpSent}</strong>
                  </p>
                )}
                <div>
                  <label className="block text-xs font-medium text-[#2A1F29]">OTP Code</label>
                  <input
                    type="text"
                    required
                    value={otp}
                    onChange={(e) => setOtp(e.target.value)}
                    placeholder="Enter 6-digit OTP"
                    className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm focus:border-[#8E2485] focus:outline-none"
                  />
                </div>
                <Button type="submit" className="w-full" disabled={busy}>
                  Verify & Sign In
                </Button>
              </form>
            )}

            <div className="border-t border-[#EAE1E8] pt-3">
              <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-[#746773]">
                {isTa
                  ? 'விரைவு டெமோ கணக்குகள் (கடவுச்சொல்: Demo@123)'
                  : 'Quick Demo Accounts (Password: Demo@123)'}
              </p>
              <div className="grid grid-cols-2 gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => quickFill('owner@kavericrafts.in')}
                  className="rounded border border-[#EAE1E8] px-2 py-1.5 text-left hover:bg-[#FAF7F2]"
                >
                  <span className="font-medium text-[#8E2485]">Org Owner</span>
                  <span className="block truncate text-[10px] text-[#746773]">Kaveri Crafts</span>
                </button>
                <button
                  type="button"
                  onClick={() => quickFill('supervisor@kavericrafts.in')}
                  className="rounded border border-[#EAE1E8] px-2 py-1.5 text-left hover:bg-[#FAF7F2]"
                >
                  <span className="font-medium text-[#8E2485]">Supervisor</span>
                  <span className="block truncate text-[10px] text-[#746773]">Production QA</span>
                </button>
                <button
                  type="button"
                  onClick={() => quickFill('clusterhead@kavericrafts.in')}
                  className="rounded border border-[#EAE1E8] px-2 py-1.5 text-left hover:bg-[#FAF7F2]"
                >
                  <span className="font-medium text-[#8E2485]">Cluster Head</span>
                  <span className="block truncate text-[10px] text-[#746773]">Thanjavur East</span>
                </button>
                <button
                  type="button"
                  onClick={() => quickFill('manager@kavericrafts.in')}
                  className="rounded border border-[#EAE1E8] px-2 py-1.5 text-left hover:bg-[#FAF7F2]"
                >
                  <span className="font-medium text-[#8E2485]">Manager</span>
                  <span className="block truncate text-[10px] text-[#746773]">Multi-Cluster BI</span>
                </button>
                <button
                  type="button"
                  onClick={() => quickFill('artisan@kavericrafts.in')}
                  className="rounded border border-[#EAE1E8] px-2 py-1.5 text-left hover:bg-[#FAF7F2]"
                >
                  <span className="font-medium text-[#8E2485]">Artisan Mobile</span>
                  <span className="block truncate text-[10px] text-[#746773]">Selvi (95/100)</span>
                </button>
                <button
                  type="button"
                  onClick={() => quickFill('superadmin@kottrav.ai')}
                  className="rounded border border-[#EAE1E8] px-2 py-1.5 text-left hover:bg-[#FAF7F2]"
                >
                  <span className="font-medium text-[#8E2485]">Super Admin</span>
                  <span className="block truncate text-[10px] text-[#746773]">Multi-Tenant</span>
                </button>
              </div>
            </div>
          </CardBody>
        </Card>

        <p className="text-center text-xs text-[#746773]">
          {isTa ? 'புதிய உற்பத்தி தொகுப்பா?' : 'New manufacturing cluster?'}{' '}
          <Link to="/register" className="font-medium text-[#8E2485] hover:underline">
            {isTa ? 'நிறுவன பணியிடத்தை பதிவு செய்க' : 'Register Organization Workspace'}
          </Link>
        </p>
      </div>
    </div>
  );
};

export const RegisterOrganizationPage: React.FC = () => {
  const { registerOrganization, preferredLanguage } = useAuth();
  const isTa = preferredLanguage === 'ta';
  const { notify } = useToast();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  const [form, setForm] = useState({
    ownerName: '',
    email: '',
    phone: '',
    password: '',
    organizationName: '',
    organizationType: 'Artisan Manufacturing Collective',
    manufacturingCategory: 'Handloom & Natural Fiber Crafts',
    location: '',
    artisanCountEstimate: 25,
    productsManufactured: 'Handwoven Baskets, Eco Mats',
  });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await registerOrganization(form);
      notify('Organization workspace created successfully');
      navigate('/dashboard');
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FAF7F2] p-4">
      <div className="w-full max-w-2xl space-y-4">
        <div className="text-center">
          <div className="mb-2 flex justify-center">
            <LanguageSwitch />
          </div>
          <img
            src={kottravaiLogo}
            alt="Kottrav.ai"
            className="mx-auto h-9 w-auto object-contain mb-2 mix-blend-multiply"
          />
          <h1 className="text-2xl font-bold text-[#2A1F29]">
            {isTa ? 'நிறுவன பணியிடத்தை பதிவு செய்க' : 'Register Organization Workspace'}
          </h1>
          <p className="mt-1 text-sm text-[#746773]">
            Isolated multi-tenant workspace is provisioned automatically after onboarding.
          </p>
        </div>

        <Card>
          <CardBody>
            <form onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="text-xs font-medium">Owner / Admin Name *</label>
                <input
                  required
                  value={form.ownerName}
                  onChange={(e) => setForm({ ...form, ownerName: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium">Organization Name *</label>
                <input
                  required
                  value={form.organizationName}
                  onChange={(e) => setForm({ ...form, organizationName: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium">Organization Type *</label>
                <select
                  value={form.organizationType}
                  onChange={(e) => setForm({ ...form, organizationType: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
                >
                  <option>Artisan Manufacturing Collective</option>
                  <option>Rural MSME Factory</option>
                  <option>Self-Help Group Federation</option>
                  <option>Handicraft Export House</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-medium">Manufacturing Category *</label>
                <input
                  required
                  value={form.manufacturingCategory}
                  onChange={(e) => setForm({ ...form, manufacturingCategory: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium">Business Location *</label>
                <input
                  required
                  placeholder="City, State"
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium">Number of Artisans *</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={form.artisanCountEstimate}
                  onChange={(e) => setForm({ ...form, artisanCountEstimate: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium">Contact Email *</label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium">Contact Phone *</label>
                <input
                  required
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-xs font-medium">Products Manufactured (comma separated)</label>
                <input
                  value={form.productsManufactured}
                  onChange={(e) => setForm({ ...form, productsManufactured: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-xs font-medium">Password *</label>
                <input
                  type="password"
                  minLength={6}
                  required
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2 flex items-center justify-between pt-2">
                <Link to="/login" className="text-xs font-medium text-[#8E2485] hover:underline">
                  Back to Login
                </Link>
                <Button type="submit" disabled={busy}>
                  {busy ? 'Creating Workspace...' : 'Create Organization Workspace'}
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>
      </div>
    </div>
  );
};

export const ForgotPasswordPage: React.FC = () => {
  const { notify } = useToast();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [step, setStep] = useState<1 | 2>(1);

  const requestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ demoResetToken?: string }>('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      if (res.demoResetToken) {
        setToken(res.demoResetToken);
        notify(`Reset token generated: ${res.demoResetToken}`);
      } else {
        notify('Check your email for the reset code.');
      }
      setStep(2);
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const resetPwd = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ email, resetToken: token, newPassword }),
      });
      notify('Password reset successful');
      navigate('/login');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FAF7F2] p-4">
      <Card className="w-full max-w-md">
        <CardBody className="space-y-4">
          <div className="flex items-center justify-between">
            <img
              src={kottravaiLogo}
              alt="Kottrav.ai"
              className="h-7 w-auto object-contain"
            />
            <LanguageSwitch />
          </div>
          <h2 className="text-lg font-bold text-[#2A1F29]">Password Recovery</h2>
          {step === 1 ? (
            <form onSubmit={requestReset} className="space-y-3">
              <div>
                <label className="text-xs font-medium">Registered Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
                />
              </div>
              <Button type="submit" className="w-full">
                Generate Reset Token
              </Button>
            </form>
          ) : (
            <form onSubmit={resetPwd} className="space-y-3">
              <div>
                <label className="text-xs font-medium">Reset Token</label>
                <input
                  required
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium">New Password</label>
                <input
                  type="password"
                  minLength={6}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
                />
              </div>
              <Button type="submit" className="w-full">
                Update Password
              </Button>
            </form>
          )}
          <Link to="/login" className="block text-center text-xs text-[#8E2485] hover:underline">
            Return to Sign In
          </Link>
        </CardBody>
      </Card>
    </div>
  );
};
