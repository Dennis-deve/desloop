/** Operator details shown on the privacy policy and terms. Set these on the web service before it is built; anything left empty is simply not shown. */
export const LEGAL = {
  operator: process.env.NEXT_PUBLIC_LEGAL_OPERATOR?.trim() || 'Destech Solutions',
  registration: process.env.NEXT_PUBLIC_LEGAL_REGISTRATION?.trim() || '',
  email: process.env.NEXT_PUBLIC_LEGAL_EMAIL?.trim() || '',
  dpcNumber: process.env.NEXT_PUBLIC_LEGAL_DPC_NUMBER?.trim() || '',
};
