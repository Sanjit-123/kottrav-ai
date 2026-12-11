import React from 'react';
import { Globe, ArrowRight } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Card, CardBody } from '../ui/Card';
import kottravaiLogo from '../../assets/kottravai-logo.png';

export const LanguageGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { hasChosenLanguage, chooseLanguage, loading } = useAuth();

  if (loading) {
    return <>{children}</>;
  }

  if (!hasChosenLanguage) {
    return (
      <div className="flex min-h-screen flex-col bg-[#FAF7F2]">
        <div className="h-1 w-full bg-[#8E2485]" />
        <div className="flex flex-1 items-center justify-center p-4">
          <div className="w-full max-w-lg space-y-6">
            <div className="text-center">
              <img
                src={kottravaiLogo}
                alt="Kottrav.ai"
                className="mx-auto h-11 w-auto object-contain mix-blend-multiply"
              />
              <h1 className="font-serif-brand mt-4 text-2xl font-semibold text-[#2A1F29]">
                Choose Your Language
              </h1>
              <p className="mt-1 text-sm font-medium text-[#746773]">
                உங்கள் மொழியைத் தேர்ந்தெடுக்கவும்
              </p>
            </div>

            <Card className="border-t-[3px] border-t-[#8E2485]">
              <CardBody className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => chooseLanguage('en')}
                  className="group flex flex-col items-start justify-between rounded-lg border border-[#DED3DC] bg-white p-5 text-left shadow-[0_1px_2px_rgba(42,31,41,0.04)] transition-all hover:border-[#8E2485] hover:bg-[#F7EDF6]/50"
                >
                  <div className="flex w-full items-center justify-between">
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#E8DCE6] bg-[#FAF7F2] text-xs font-bold text-[#8E2485]">
                      EN
                    </span>
                    <ArrowRight className="h-4 w-4 text-[#746773] transition-transform group-hover:translate-x-0.5 group-hover:text-[#8E2485]" />
                  </div>
                  <div className="mt-4">
                    <p className="text-base font-semibold text-[#2A1F29]">English</p>
                    <p className="mt-1 text-xs text-[#746773]">
                      Continue in English for ERP & Artisan Portal
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => chooseLanguage('ta')}
                  className="group flex flex-col items-start justify-between rounded-lg border border-[#DED3DC] bg-white p-5 text-left shadow-[0_1px_2px_rgba(42,31,41,0.04)] transition-all hover:border-[#8E2485] hover:bg-[#F7EDF6]/50"
                >
                  <div className="flex w-full items-center justify-between">
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#E8DCE6] bg-[#FAF7F2] text-xs font-bold text-[#8E2485]">
                      த
                    </span>
                    <ArrowRight className="h-4 w-4 text-[#746773] transition-transform group-hover:translate-x-0.5 group-hover:text-[#8E2485]" />
                  </div>
                  <div className="mt-4">
                    <p className="text-base font-semibold text-[#2A1F29]">தமிழ் (Tamil)</p>
                    <p className="mt-1 text-xs text-[#746773]">
                      பணிகள், வருகை மற்றும் ஊதியத்திற்கு தமிழில் தொடரவும்
                    </p>
                  </div>
                </button>
              </CardBody>
            </Card>

            <p className="flex items-center justify-center gap-1.5 text-xs text-[#746773]">
              <Globe className="h-3.5 w-3.5" />
              You can switch between English and தமிழ் anytime from the header.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
};
