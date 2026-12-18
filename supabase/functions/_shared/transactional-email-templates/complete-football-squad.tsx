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

interface Props {
  name?: string
  team_name?: string
  current?: number
  required?: number
  tournament_url?: string
}

const Email = ({ name, team_name, current, required, tournament_url }: Props) => {
  const missing = typeof current === 'number' && typeof required === 'number' ? required - current : null
  return (
    <Html lang="ar" dir="rtl">
      <Head />
      <Preview>كمّل فريقك في بطولة كرة القدم قبل انطلاق المباريات</Preview>
      <Body style={main}>
        <Container style={container}>
          <Heading style={h1}>كمّل فريقك في بطولة كرة القدم ⚽</Heading>
          <Text style={text}>{name ? `أهلاً ${name},` : 'أهلاً،'}</Text>
          <Text style={text}>
            أنت مسؤول عن فريق {team_name ? <strong>{team_name}</strong> : 'فريقك'} في بطولة كرة القدم،
            وعدد اللاعبين المسجّلين لديك أقل من العدد المطلوب.
          </Text>
          <Section style={card}>
            <Text style={{ ...strongText, margin: 0 }}>
              {team_name ?? 'فريقك'}: {current ?? 0} من {required ?? 16} لاعب
              {missing !== null && missing > 0 ? ` — ناقص ${missing}` : ''}
            </Text>
          </Section>
          <Text style={text}>
            تقدر تدعو لاعبين من التطبيق، أو تختار من اللاعبين الحرّين المتاحين. لو ما اكتمل الفريق قبل
            المباراة، بنعتبر الفريق منسحب.
          </Text>
          <Button style={button} href={tournament_url ?? `${APP_URL}/tournaments`}>
            أكمل تسجيل فريقك
          </Button>
          <SupportBlock />
        </Container>
      </Body>
    </Html>
  )
}

export const template = {
  component: Email,
  subject: 'كمّل فريقك في بطولة كرة القدم قبل انطلاق المباريات',
  displayName: 'إكمال فريق كرة القدم',
  previewData: { name: 'أحمد', team_name: 'الصقور', current: 14, required: 16 },
} satisfies TemplateEntry
