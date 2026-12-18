/// <reference types="npm:@types/react@18.3.1" />

import * as React from 'npm:react@18.3.1'
import { Link, Text } from 'npm:@react-email/components@0.0.22'

import { APP_NAME, SITE_URL, SUPPORT_EMAIL as SUPPORT_ADDRESS } from '../email/config.ts'

export const APP_URL = SITE_URL ?? 'http://localhost:8080'
export const SUPPORT_EMAIL = SUPPORT_ADDRESS
export { APP_NAME }

export const main = {
  backgroundColor: '#ffffff',
  fontFamily: "'Segoe UI', Tahoma, Arial, sans-serif",
}
export const container = {
  padding: '24px 26px',
  maxWidth: '600px',
  textAlign: 'right' as const,
}
export const h1 = {
  fontSize: '22px',
  fontWeight: 'bold' as const,
  color: '#1B2A4E',
  margin: '0 0 18px',
}
export const text = {
  fontSize: '15px',
  color: '#3d4557',
  lineHeight: '1.8',
  margin: '0 0 16px',
}
export const strongText = { ...text, color: '#1B2A4E', fontWeight: 'bold' as const }
export const button = {
  backgroundColor: '#BE4110',
  color: '#ffffff',
  fontSize: '15px',
  fontWeight: 'bold' as const,
  borderRadius: '10px',
  padding: '13px 26px',
  textDecoration: 'none',
  display: 'inline-block',
}
export const card = {
  backgroundColor: '#F4F6FA',
  borderRadius: '12px',
  padding: '14px 18px',
  margin: '0 0 16px',
}
export const footerText = {
  fontSize: '12px',
  color: '#8b90a0',
  lineHeight: '1.7',
  margin: '26px 0 0',
}
export const link = { color: '#BE4110', textDecoration: 'underline' }

export const SupportBlock = () => (
  <Text style={footerText}>
    لأي مشكلة في التسجيل أو أي ملاحظة، تواصل معنا مباشرة على{' '}
    <Link href={`mailto:${SUPPORT_EMAIL}`} style={link}>
      {SUPPORT_EMAIL}
    </Link>{' '}
    أو على تيمز.
    <br />
    فريق فوز
  </Text>
)
