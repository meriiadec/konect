# Konect

Konect est un MVP de marketplace locale pour connecter trois groupes :

- les commerçants qui veulent publier leurs produits ;
- les opérateurs terrain qui veulent recevoir des missions ;
- les clients qui consultent le catalogue et commandent via WhatsApp.

## Stack

- Next.js App Router
- React
- Tailwind CSS
- Supabase Database + Storage
- Déploiement prévu sur Vercel

## Installation

```bash
npm install
npm run dev
```

Ouvre ensuite `http://localhost:3000`.

## Variables d'environnement

Crée un fichier `.env.local`, puis renseigne :

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `ADMIN_PASSWORD`
- `ADMIN_SESSION_SECRET` (obligatoire pour signer les sessions admin, distinct de `ADMIN_PASSWORD` ; génère-le avec `openssl rand -hex 32`).
- `SUPABASE_SERVICE_ROLE_KEY` (obligatoire pour le chargement du tableau de bord et la modération des produits ; côté serveur uniquement, sans préfixe `NEXT_PUBLIC_`).

Ne partage jamais `.env.local`, `ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET` ou `SUPABASE_SERVICE_ROLE_KEY`.

Après 5 échecs de connexion admin dans une fenêtre de 15 minutes, les tentatives suivantes reçoivent un statut `429` avec `Retry-After` jusqu'à la fin de cette fenêtre. La limite est par IP sur Vercel (en-tête fourni par la plateforme) et commune aux clients sans IP de confiance. Les compteurs sont en mémoire : ils sont réinitialisés au redémarrage et ne sont pas partagés entre les instances. Pour une limite globale en déploiement multi-instance, utilise un limiteur partagé.

## Pages principales

- `/` : page d'accueil
- `/commercant` : inscription commerçant
- `/operateur` : inscription opérateur
- `/produits` : catalogue public
- `/produits/ajouter` : ajout produit
- `/admin` : dashboard admin protégé par cookie HTTP-only

## Supabase

Le dossier `supabase/schema.sql` contient une base de départ pour créer les tables, le bucket Storage et des politiques RLS minimales.

Avant une vraie mise en ligne, vérifie les politiques RLS selon le niveau de confidentialité voulu, surtout pour les numéros de téléphone et les produits en attente.

## Scripts

```bash
npm run lint
npm run build
npm run start
```
