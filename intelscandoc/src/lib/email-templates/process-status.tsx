import * as React from 'react'
import { Body, Button, Container, Head, Heading, Html, Preview, Text } from '@react-email/components'
import type { TemplateEntry } from './registry'

interface Props {
  name?: string
  code?: string
  title?: string
  status?: string
  note?: string
  url?: string
}

const ProcessStatusEmail = ({ name, code, title, status, note, url }: Props) => (
  <Html lang="pt-BR" dir="ltr">
    <Head />
    <Preview>{`Processo ${code ?? ''} agora está em: ${status ?? 'nova etapa'}`}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Text style={brand}>IntelScan Doc</Text>
        <Heading style={h1}>Atualização do seu processo</Heading>
        <Text style={text}>{name ? `Olá, ${name}.` : 'Olá.'}</Text>
        <Text style={text}>
          O processo <strong>{code ?? ''}</strong>{title ? ` — ${title}` : ''} mudou de etapa e agora está em{' '}
          <strong>{status ?? 'nova etapa'}</strong>.
        </Text>
        {note ? <Text style={box}>{note}</Text> : null}
        {url ? <Button href={url} style={button}>Ver processo</Button> : null}
        <Text style={muted}>Você recebeu este aviso porque é o responsável por este processo.</Text>
      </Container>
    </Body>
  </Html>
)

export const template = {
  component: ProcessStatusEmail,
  subject: (d: Record<string, any>) => `Processo ${d['code'] ?? ''}: ${d['status'] ?? 'atualização'}`,
  displayName: 'Mudança de etapa do processo',
  previewData: { name: 'Maria', code: 'PRC-2026-0001', title: 'Residência unifamiliar', status: 'Exigências', note: 'Nova exigência: anexar ART atualizada até 30/10.', url: 'https://example.com' },
} satisfies TemplateEntry

const main = { backgroundColor: '#ffffff', fontFamily: 'Arial, sans-serif' }
const container = { padding: '24px 28px', maxWidth: '560px' }
const brand = { fontSize: '13px', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase' as const, color: '#0f2a44' }
const h1 = { fontSize: '22px', color: '#0f2a44', margin: '12px 0' }
const text = { fontSize: '15px', lineHeight: '22px', color: '#1f2937' }
const box = { fontSize: '14px', background: '#f3f4f6', padding: '12px 14px', borderRadius: '6px', color: '#1f2937' }
const button = { backgroundColor: '#0f2a44', color: '#ffffff', padding: '12px 20px', borderRadius: '6px', fontSize: '14px', textDecoration: 'none' }
const muted = { fontSize: '12px', color: '#6b7280', marginTop: '24px' }
