/// <reference types="npm:@types/react@18.3.1" />

import * as React from 'npm:react@18.3.1'
import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Html,
  Preview,
  Section,
  Text,
} from 'npm:@react-email/components@0.0.22'

import type { TemplateEntry } from './registry.ts'
import { APP_URL, SupportBlock, button, card, container, h1, main, strongText, text } from './shared.tsx'

interface TournamentLine {
  name?: string
  starts_on?: string
}

interface Props {
  name?: string
  tournaments?: TournamentLine[]
}

const Email = ({ name, tournaments = [] }: Props) => (
  <Html lang="ar" dir="rtl">
    <Head />
    <Preview>تم اعتماد القرعة ونشر جدول المباريات — شوف مباراتك</Preview>
    <Body style={main}>
      <Container style={container}>
        <Heading style={h1}>تم اعتماد القرعة ونشر جدول المباريات 🎉</Heading>
        <Text style={text}>{name ? `أهلاً ${name},` : 'أهلاً،'}</Text>
        <Text style={text}>
          اعتمدنا القرعة ونشرنا جدول المباريات لبطولات فوز. تقدر تشوف مباراتك
          وموعدها ومكانها من التطبيق الآن.
        </Text>
        {tournaments.length > 0 && (
          <Section style={card}>
            <Text style={{ ...strongText, margin: '0 0 8px' }}>بطولاتك المسجّل فيها:</Text>
            {tournaments.map((item, index) => (
              <Text key={index} style={{ ...text, margin: '0 0 4px' }}>
                • {item.name}
                {item.starts_on ? ` — تبدأ ${item.starts_on}` : ''}
              </Text>
            ))}
          </Section>
        )}
        <Text style={text}>شجّع فريقك واحضر مبارياتك، ونشوفكم في الملعب 💪</Text>
        <Button style={button} href={`${APP_URL}/tournaments`}>
          شوف جدول مبارياتك
        </Button>
        <SupportBlock />
      </Container>
    </Body>
  </Html>
)

export const template = {
  component: Email,
  subject: 'تم اعتماد القرعة ونشر جدول المباريات — شوف مباراتك',
  displayName: 'إعلان اعتماد القرعة',
  previewData: {
    name: 'أحمد',
    tournaments: [{ name: 'بطولة البادل', starts_on: '٧ أكتوبر' }],
  },
} satisfies TemplateEntry
