import React from 'react';
import {
  Briefcase,
  GraduationCap,
  HeartPulse,
  HelpCircle,
  Home,
  ShieldCheck,
  Siren,
  Utensils,
  Wallet,
} from 'lucide-react';

export const CategoryIcon: React.FC<{
  name: string;
  className?: string;
}> = ({ name, className = 'h-5 w-5' }) => {
  switch (name) {
    case 'HeartPulse':
      return <HeartPulse className={className} />;
    case 'Utensils':
      return <Utensils className={className} />;
    case 'GraduationCap':
      return <GraduationCap className={className} />;
    case 'Briefcase':
      return <Briefcase className={className} />;
    case 'ShieldCheck':
      return <ShieldCheck className={className} />;
    case 'Home':
      return <Home className={className} />;
    case 'Wallet':
      return <Wallet className={className} />;
    case 'Siren':
      return <Siren className={className} />;
    default:
      return <HelpCircle className={className} />;
  }
};
