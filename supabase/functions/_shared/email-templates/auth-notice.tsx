/// <reference types="npm:@types/react@18.3.1" />
import * as React from 'npm:react@18.3.1'
import { Body, Container, Head, Heading, Html, Link, Preview, Text } from 'npm:@react-email/components@0.0.22'

const noticeStyle = {
  main: { backgroundColor: '#ffffff', fontFamily: 'Arial, sans-serif' },
  container: { padding: '20px 25px' },
  h1: { fontSize: '22px', fontWeight: 'bold' as const, color: '#000000', margin: '0 0 20px' },
  text: { fontSize: '14px', color: '#55575d', lineHeight: '1.5', margin: '0 0 25px' },
  footer: { fontSize: '12px', color: '#999999', margin: '30px 0 0' },
}

/** Generic account notice (password changed, email changed, …) — no action link. */
export const AuthNoticeEmail = ({ siteName, siteUrl, heading, children }: { siteName: string; siteUrl: string; heading: string; children: React.ReactNode }) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>{heading}</Preview>
    <Body style={noticeStyle.main}>
      <Container style={noticeStyle.container}>
        <Heading style={noticeStyle.h1}>{heading}</Heading>
        <Text style={noticeStyle.text}>{children}</Text>
        <Text style={noticeStyle.footer}>
          <Link href={siteUrl} style={{ color: '#999999' }}>{siteName}</Link>
        </Text>
      </Container>
    </Body>
  </Html>
)

export default AuthNoticeEmail
