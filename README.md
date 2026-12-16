# Ponto Hotel — Ponto digital de funcionários

Aplicação web de registro de ponto para funcionários de hotel, com login individual, marcação de entrada/saída e histórico em tempo real.

## O que faz

- Login com e-mail e senha (Firebase Authentication).
- Registro de ponto com data/hora, gravado na coleção `timeRecords` do Firestore por usuário.
- Histórico dos registros do funcionário logado, atualizado em tempo real (`onSnapshot`), com destaque para os registros do dia.
- Suporte a autenticação biométrica do aparelho (WebAuthn / `PublicKeyCredential`) quando disponível, com credencial guardada localmente.
- Relógio ao vivo na tela de marcação.

## Stack

- React + Vite
- Firebase: Authentication, Cloud Firestore e Hosting (site `ponto-hotel`, pasta `dist`)
- Tailwind CSS e Lucide React

## Como rodar

Pré-requisitos: Node.js e um projeto Firebase com Authentication (e-mail/senha) e Firestore. A configuração fica em `src/firebase.ts` — troque pelos dados do seu projeto.

```bash
npm install
npm run dev
```

Build de produção:

```bash
npm run build
```

## Estrutura

- `src/App.jsx` — sistema completo: login, marcação, histórico e biometria
- `src/firebase.ts` — inicialização do Firebase
- `firebase.json` — configuração do Firebase Hosting
