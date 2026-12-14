// Gilded Grotto Anglers — content tables: species, rods, bait, mutations, dock regulars.
// Everything here is original: names, colours and numbers were invented for this entry.

export const RARITY = {
  common:    { label: 'Common',    color: '#b8c7d9', glow: 'rgba(184,199,217,0.0)',  odds: 0 },
  uncommon:  { label: 'Uncommon',  color: '#7fe0a8', glow: 'rgba(127,224,168,0.35)', odds: 6 },
  rare:      { label: 'Rare',      color: '#5ec8ff', glow: 'rgba(94,200,255,0.45)',  odds: 45 },
  epic:      { label: 'Epic',      color: '#c792ff', glow: 'rgba(199,146,255,0.55)', odds: 320 },
  legendary: { label: 'Legendary', color: '#ffc94d', glow: 'rgba(255,201,77,0.65)',  odds: 4200 },
  secret:    { label: 'SECRET',    color: '#ff6ec7', glow: 'rgba(255,110,199,0.75)', odds: 50000 },
};

// zone: 0 shallows, 1 mid-water, 2 deep, 3 grotto (secret), night: only bites after dark
// behaviour: smooth | dart | sinker | floater  (how it moves in the balance bar)
export const SPECIES = [
  { id:'minnow',   name:'Sunset Minnow',    zone:0, rarity:'common',    cm:[8,18],   kg:[0.05,0.3],  value:6,   body:'#f2b879', fin:'#d97f4a', behaviour:'smooth',  speed:0.55, shape:0 },
  { id:'perch',    name:'Dock Perch',       zone:0, rarity:'common',    cm:[14,30],  kg:[0.2,0.9],   value:11,  body:'#9fc46a', fin:'#5d8a3c', behaviour:'smooth',  speed:0.6,  shape:1 },
  { id:'koi',      name:'Ember Koi',        zone:0, rarity:'rare',      cm:[25,55],  kg:[0.8,3.2],   value:85,  body:'#ff8a5c', fin:'#ffd166', behaviour:'dart',    speed:0.9,  shape:2 },
  { id:'guppy',    name:'Lantern Guppy',    zone:0, rarity:'uncommon',  cm:[6,14],   kg:[0.03,0.15], value:22,  body:'#ffe08a', fin:'#ff9e5e', behaviour:'dart',    speed:0.8,  shape:0, night:true },
  { id:'bass',     name:'Reed Bass',        zone:1, rarity:'common',    cm:[22,48],  kg:[0.6,2.6],   value:26,  body:'#6fae8f', fin:'#3d6b52', behaviour:'sinker',  speed:0.65, shape:1 },
  { id:'trout',    name:'Glass Trout',      zone:1, rarity:'uncommon',  cm:[28,60],  kg:[0.9,3.8],   value:48,  body:'#a8d8e8', fin:'#5e9db8', behaviour:'smooth',  speed:0.75, shape:2 },
  { id:'eel',      name:'Moon Eel',         zone:1, rarity:'rare',      cm:[45,95],  kg:[1.2,4.5],   value:140, body:'#8f7fe8', fin:'#5a48b8', behaviour:'dart',    speed:1.0,  shape:3, night:true },
  { id:'ray',      name:'Dusk Ray',         zone:1, rarity:'epic',      cm:[60,120], kg:[4,14],      value:340, body:'#7a6fd0', fin:'#4a3f9e', behaviour:'floater', speed:0.7,  shape:4 },
  { id:'angler',   name:'Lantern Angler',   zone:2, rarity:'uncommon',  cm:[30,65],  kg:[1.5,6],     value:95,  body:'#4a5a8a', fin:'#2c3860', behaviour:'sinker',  speed:0.7,  shape:1 },
  { id:'viper',    name:'Abyss Viperfish',  zone:2, rarity:'rare',      cm:[35,80],  kg:[1,5],       value:230, body:'#3ec6b8', fin:'#1d7a70', behaviour:'dart',    speed:1.1,  shape:3 },
  { id:'oarfish',  name:'Gilded Oarfish',   zone:2, rarity:'epic',      cm:[120,260],kg:[12,42],     value:720, body:'#e8c85a', fin:'#b8862e', behaviour:'floater', speed:0.8,  shape:3 },
  { id:'levi',     name:'Old King Leviathan',zone:2,rarity:'legendary', cm:[220,420],kg:[60,180],    value:2400,body:'#ffd94d', fin:'#ff8a3c', behaviour:'dart',    speed:1.15, shape:4 },
  { id:'crystal',  name:'Crystal Tetra',    zone:3, rarity:'rare',      cm:[10,24],  kg:[0.1,0.6],   value:380, body:'#aef4ff', fin:'#ff9ee8', behaviour:'dart',    speed:0.95, shape:0 },
  { id:'prism',    name:'Prism Serpent',    zone:3, rarity:'epic',      cm:[70,150], kg:[3,11],      value:1100,body:'#ff9ee8', fin:'#7af2ff', behaviour:'smooth',  speed:0.9,  shape:3 },
  { id:'heart',    name:'Heart of the Grotto',zone:3,rarity:'secret',   cm:[40,80],  kg:[2,7],       value:5000,body:'#ff6ec7', fin:'#ffe08a', behaviour:'dart',    speed:1.2,  shape:2 },
];

// Rods: control = balance-bar height in px, depth = deepest zone reachable, maxKg = weight gate.
export const RODS = [
  { name:'Bamboo Rod',      price:0,    luck:0,   control:150, depth:1, maxKg:6 },
  { name:'Reedwood Rod',    price:180,  luck:15,  control:175, depth:2, maxKg:18 },
  { name:'Sunset Carbon',   price:650,  luck:40,  control:205, depth:2, maxKg:55 },
  { name:'Deep King Rod',   price:1800, luck:85,  control:235, depth:2, maxKg:220 },
  { name:'Grotto Crystal Rod', price:-1, luck:160, control:270, depth:3, maxKg:400, secret:true },
];

export const BAITS = [
  { name:'Plain Worm',    price:0,   luck:0 },
  { name:'Glow Grub',     price:90,  luck:25 },
  { name:'Ember Shrimp',  price:320, luck:60 },
  { name:'Moon Pearl Bait', price:900, luck:120 },
];

// Mutations multiply value and recolour the catch card.
export const MUTATIONS = [
  { name:'Gilded',  mult:3, color:'#ffd94d', chance:0.012 },
  { name:'Moonlit', mult:4, color:'#bfe3ff', chance:0.006 },
  { name:'Ember',   mult:5, color:'#ff7a4d', chance:0.003 },
  { name:'Prismatic', mult:8, color:'#ff9ee8', chance:0.0012 },
];

// Simulated dock community: names, rod flavour, chat lines. No network anywhere.
export const NPCS = [
  { name:'@mika_fishes', rod:'Sunset Carbon', color:'#ffb3c7', hat:'#e85d8a',
    lines:['anyone seen a Moon Eel tonight?','my luck is at 85%!!','grotto is real, trust me','just missed a Gilded Koi :('] },
  { name:'@old_tomas', rod:'Deep King Rod', color:'#a8d8e8', hat:'#3d6b8a',
    lines:['deep zone pays, kid','wind is perfect today','that whirlpool... watch it','sell at market peak!'] },
  { name:'@prism.pip', rod:'Reedwood Rod', color:'#c9f2c0', hat:'#5d9e4a',
    lines:['PERFECT catch!!','bestiary 62% lets gooo','trade offers open','ember shrimp = rare magnet'] },
  { name:'@captain_koi', rod:'Bamboo Rod', color:'#ffe08a', hat:'#b8862e',
    lines:['first day here, hi all','how deep can bamboo go?','quota almost done','sunset bites best'] },
];

export const FEED_NAMES = ['@mika_fishes','@old_tomas','@prism.pip','@captain_koi','@nocturne','@baitbandit','@sardine_sam','@luna_casts'];
