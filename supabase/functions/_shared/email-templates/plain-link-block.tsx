/// <reference types="npm:@types/react@18.3.1" />

import * as React from 'npm:react@18.3.1'
import { Text } from 'npm:@react-email/components@0.0.22'

interface PlainLinkBlockProps {
  /** Primary URL (code entry page) */
  primaryUrl: string
  /** Optional one-time link */
  secondaryUrl?: string
  primaryLabel?: string
  secondaryLabel?: string
}

/**
 * Some corporate mail gateways (Outlook / Proofpoint / SafeLinks) block or
 * rewrite buttons and hyperlinks. We therefore also print the raw URLs as
 * plain, non-linked text so users can copy and paste them into a browser.
 */
export const PlainLinkBlock = ({
  primaryUrl,
  secondaryUrl,
  primaryLabel = 'Page link',
  secondaryLabel = 'One-time link',
}: PlainLinkBlockProps) => (
  <table style={box} cellPadding={0} cellSpacing={0} role="presentation" width="100%">
    <tbody>
      <tr>
        <td style={cell}>
          <Text style={hint}>
            Button not working, or blocked by your organization&rsquo;s email
            protection? Copy the address below and paste it into your browser.
          </Text>
          <Text style={label}>{primaryLabel}</Text>
          <Text style={url}>{primaryUrl}</Text>
          {secondaryUrl ? (
            <>
              <Text style={label}>{secondaryLabel}</Text>
              <Text style={url}>{secondaryUrl}</Text>
            </>
          ) : null}
        </td>
      </tr>
    </tbody>
  </table>
)

export default PlainLinkBlock

const box = {
  backgroundColor: '#f5f6f8',
  borderRadius: '8px',
  margin: '24px 0 0',
}
const cell = { padding: '16px 18px' }
const hint = {
  fontSize: '12px',
  color: '#55575d',
  lineHeight: '1.5',
  margin: '0 0 12px',
}
const label = {
  fontSize: '11px',
  fontWeight: 'bold' as const,
  color: '#55575d',
  textTransform: 'uppercase' as const,
  letterSpacing: '0.5px',
  margin: '0 0 4px',
}
const url = {
  fontSize: '12px',
  fontFamily: 'Consolas, Menlo, monospace',
  color: '#000000',
  wordBreak: 'break-all' as const,
  margin: '0 0 12px',
}
