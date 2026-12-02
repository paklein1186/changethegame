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
  Text,
} from 'npm:@react-email/components@0.0.22'

interface MagicLinkEmailProps {
  siteName: string
  confirmationUrl: string
}

export const MagicLinkEmail = ({
  siteName,
  confirmationUrl,
}: MagicLinkEmailProps) => (
  <Html lang="fr" dir="ltr">
    <Head>
      <style>{darkModeCss}</style>
    </Head>
    <Preview>Votre lien de connexion · Your sign-in link</Preview>
    <Body style={main}>
      <Container style={container}>
        <Text style={text}>Bonjour,</Text>
        <Text style={text}>Cliquez sur ce lien pour vous connecter à changethegame. Il est valable une heure et ne sert qu'une fois.</Text>
        <Button className="dm-btn" style={button} href={confirmationUrl}>
          Me connecter
        </Button>
        <Text style={footer}>Si vous n'avez rien demandé, ignorez ce message.</Text>
        <Text style={footer}>—</Text>
        <Text style={text}>Hello,</Text>
        <Text style={text}>Click this link to sign in to changethegame. It is valid for one hour and works only once.</Text>
        <Button className="dm-btn" style={button} href={confirmationUrl}>
          Sign in
        </Button>
        <Text style={footer}>If you did not ask for it, ignore this message.</Text>
      </Container>
    </Body>
  </Html>
)

export default MagicLinkEmail

const main = { backgroundColor: '#ffffff', fontFamily: 'Arial, sans-serif' }
const container = { padding: '20px 25px' }
const h1 = {
  fontSize: '22px',
  fontWeight: 'bold' as const,
  color: 'hsl(250, 30%, 8%)',
  margin: '0 0 20px',
}
const text = {
  fontSize: '14px',
  color: 'hsl(250, 12%, 46%)',
  lineHeight: '1.5',
  margin: '0 0 25px',
}
const button = {
  backgroundColor: 'hsl(262, 83%, 58%)',
  color: '#ffffff',
  fontSize: '14px',
  border: '1px solid hsl(262, 83%, 58%)',
  borderRadius: '12px',
  padding: '12px 20px',
  textDecoration: 'none',
}
const footer = { fontSize: '12px', color: '#999999', margin: '30px 0 0' }
// Rendered as a text child, which React may HTML-escape: keep this CSS free of >, &, and quotes.
const darkModeCss = `
  @media (prefers-color-scheme: dark) {
    .dm-btn { background-color: hsl(262, 83%, 65%) !important; color: #ffffff !important; }
  }
  [data-ogsc] .dm-btn { background-color: hsl(262, 83%, 65%) !important; color: #ffffff !important; }
  [data-ogsb] .dm-btn { background-color: hsl(262, 83%, 65%) !important; color: #ffffff !important; }
`
