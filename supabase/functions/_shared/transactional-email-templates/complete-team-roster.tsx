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

interface TeamLine {
  team_name?: string
  tournament?: string
  current?: number
  required?: number
}

interface Props {
  name?: string
  teams?: TeamLine[]
}

const Email = ({ name, teams = [] }: Props) => (
  <Html lang="ar" dir="rtl">
    <Head />
    <Preview>فريقك ناقص — أكمله قبل المباراة وإلا يُعتبر منسحباً</Preview>
    <Body style={main}>
      <Container style={container}>
        <Heading style={h1}>فريقك ناقص — أكمله قبل المباراة ⏳</Heading>
        <Text style={text}>{name ? `أهلاً ${name},` : 'أهلاً،'}</Text>
        <Text style={text}>
          تم اعتماد القرعة ونشر جدول المباريات، ولاحظنا أن عدد لاعبي فريقك أقل من العدد المطلوب:
        </Text>
        {teams.length > 0 && (
          <Section style={card}>
            {teams.map((item, index) => (
              <Text key={index} style={{ ...strongText, margin: '0 0 6px' }}>
                • {item.team_name} — {item.tournament}: {item.current ?? 0} من {item.required ?? 0} لاعب
              </Text>
            ))}
          </Section>
        )}
        <Text style={text}>
          لو ما اكتمل الفريق قبل موعد المباراة، بنعتبر الفريق منسحب. ادخل التطبيق وأكمل تسجيل فريقك
          بدعوة اللاعبين الناقصين.
        </Text>
        <Button style={button} href={`${APP_URL}/tournaments`}>
          أكمل تسجيل فريقك
        </Button>
        <SupportBlock />
      </Container>
    </Body>
  </Html>
)

export const template = {
  component: Email,
  subject: 'فريقك ناقص — أكمله قبل المباراة وإلا يُعتبر منسحباً',
  displayName: 'تنبيه فريق ناقص',
  previewData: {
    name: 'أحمد',
    teams: [{ team_name: 'الصقور', tournament: 'بطولة كرة الطائرة', current: 4, required: 6 }],
  },
} satisfies TemplateEntry
