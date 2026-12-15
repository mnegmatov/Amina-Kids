import React from 'react';
import { ShieldCheck, Sparkles, Award } from 'lucide-react';
import { imageAttributes } from '../lib/images';

export const AboutPage: React.FC = () => {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-10">
      {/* Hero section */}
      <div className="text-center max-w-2xl mx-auto space-y-3">
        <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#C88B80]">О бренде</span>
        <h1 className="text-3xl sm:text-4xl font-serif font-normal text-[#4A3A0B] tracking-tight">
          История AMINA KIDS
        </h1>
        <p className="text-sm text-[#7A695D] leading-relaxed">
          AMINA KIDS — детская одежда для повседневной жизни, прогулок и отдыха.
        </p>
      </div>

      {/* Philosophy Banner */}
      <div className="bg-white rounded-[28px] p-7 sm:p-11 border border-[#EBE3D6] shadow-[0_6px_28px_rgba(74,58,11,0.03)] grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
        <div className="space-y-5">
          <h2 className="text-2xl sm:text-3xl font-serif font-normal text-[#4A3A0B] leading-snug">
            Наша философия — Нежность и качество
          </h2>
          <p className="text-sm text-[#7A695D] leading-relaxed">
            Подбираем детскую одежду для игр, прогулок и отдыха. Состав и особенности каждой модели указаны в карточке товара.
          </p>
          <div className="space-y-2.5 text-xs text-[#4A3A0B] font-semibold pt-1">
            <div className="flex items-center gap-3 rounded-2xl bg-[#FAF6F0] border border-[#EFE7D8] px-4 py-3">
              <Sparkles className="w-4 h-4 text-[#C88B80] shrink-0" />
              <span>Одежда на каждый день</span>
            </div>
            <div className="flex items-center gap-3 rounded-2xl bg-[#FAF6F0] border border-[#EFE7D8] px-4 py-3">
              <ShieldCheck className="w-4 h-4 text-[#C88B80] shrink-0" />
              <span>Внимание к деталям и удобству</span>
            </div>
            <div className="flex items-center gap-3 rounded-2xl bg-[#FAF6F0] border border-[#EFE7D8] px-4 py-3">
              <Award className="w-4 h-4 text-[#C88B80] shrink-0" />
              <span>Натуральные и мягкие ткани</span>
            </div>
          </div>
        </div>

        <div className="aspect-[4/3] rounded-[22px] overflow-hidden shadow-md border border-[#EBE3D6] bg-[#FAF6F0]">
          <img
            src="/editorial/about.jpg"
            {...imageAttributes('/editorial/about.jpg')}
            sizes="(max-width: 768px) 92vw, 440px"
            alt="Детскую одежду складывают на столе"
            className="w-full h-full object-cover"
            loading="lazy"
            decoding="async"
          />
        </div>
      </div>
    </div>
  );
};
