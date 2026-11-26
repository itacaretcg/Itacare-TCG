/**
 * Script de Seed de Demonstração para Leilões do Itacaré TCG
 * Uso: npx tsx backend/scripts/seed-auctions.ts
 */

import mongoose from 'mongoose';
import { Auction, User } from '../src/models.js';
import { config } from '../src/config.js';

async function seedAuctions() {
  await mongoose.connect(config.mongoUri);
  console.log('[Seed] Conectado ao MongoDB');

  const admin = await User.findOne({ role: 'admin' }) || await User.findOne();
  if (!admin) {
    console.error('Nenhum usuário encontrado para ser criador dos leilões.');
    process.exit(1);
  }

  const now = new Date();

  // 1. Leilão Ao Vivo (Ativo agora, termina em 2 horas)
  const liveAuction = {
    title: 'Charizard Holo Base Set 1999 (Shadowless)',
    description: 'Carta lendária de colecionador, impecável, sem arranhões no foil, guardada em sleeve e toploader desde a abertura.',
    game: 'pokemon',
    setName: 'Base Set',
    rarity: 'Rare Holo',
    condition: 'NM',
    photos: [
      'https://images.pokemontcg.io/base1/4_hires.png',
      'https://res.cloudinary.com/demo/image/upload/sample.jpg',
    ],
    startingPrice: 350,
    currentPrice: 420,
    totalBids: 6,
    startTime: new Date(now.getTime() - 24 * 60 * 60 * 1000), // Começou ontem
    endTime: new Date(now.getTime() + 2 * 60 * 60 * 1000), // Termina em 2 horas
    antiSnipingSeconds: 120,
    status: 'active',
    paymentStatus: 'none',
    createdBy: admin._id,
  };

  // 2. Leilão Agendado (Começa amanhã)
  const scheduledAuction = {
    title: 'Mago Negro (Dark Magician) 1ª Edição LOB-005',
    description: 'Edição Legend of Blue Eyes White Dragon original em português, cantos perfeitos, centrado.',
    game: 'yugioh',
    setName: 'Legend of Blue Eyes White Dragon',
    rarity: 'Ultra Rare',
    condition: 'NM',
    photos: [
      'https://images.ygoprodeck.com/images/cards/46986414.jpg',
    ],
    startingPrice: 200,
    currentPrice: 200,
    totalBids: 0,
    startTime: new Date(now.getTime() + 24 * 60 * 60 * 1000), // Começa amanhã
    endTime: new Date(now.getTime() + 4 * 24 * 60 * 60 * 1000), // Termina em 4 dias
    antiSnipingSeconds: 120,
    status: 'scheduled',
    paymentStatus: 'none',
    createdBy: admin._id,
  };

  // 3. Leilão Recém-Encerrado
  const endedAuction = {
    title: 'Pikachu Illustrator Promo (Comemorativo)',
    description: 'Item de exibição comemorativo especial de torneio.',
    game: 'pokemon',
    setName: 'Promo',
    rarity: 'Secret Rare',
    condition: 'NM',
    photos: [
      'https://images.pokemontcg.io/basep/1_hires.png',
    ],
    startingPrice: 500,
    currentPrice: 850,
    totalBids: 14,
    startTime: new Date(now.getTime() - 48 * 60 * 60 * 1000),
    endTime: new Date(now.getTime() - 2 * 60 * 60 * 1000), // Terminou há 2h
    antiSnipingSeconds: 120,
    status: 'ended',
    paymentStatus: 'paid',
    createdBy: admin._id,
  };

  await Auction.deleteMany({ title: { $in: [liveAuction.title, scheduledAuction.title, endedAuction.title] } });
  await Auction.create([liveAuction, scheduledAuction, endedAuction]);

  console.log('✅ 3 Leilões de demonstração criados com sucesso!');
  await mongoose.disconnect();
}

seedAuctions().catch((err) => {
  console.error('Erro no seed de leilões:', err);
  process.exit(1);
});
