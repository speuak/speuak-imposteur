# 🎭 Salle de jeux — Le jeu de l'imposteur

© SPEUAK

Jeu de soirée pour 3 à 12 joueurs, chacun sur son téléphone, où qu'il soit.
Trois modes, jouables entièrement à distance, sans se parler de vive voix :

- **Mot secret** : tous connaissent le mot sauf l'imposteur (qui ne voit que la
  catégorie). Indices écrits à tour de rôle, affichés à tous, puis vote secret.
  Imposteur démasqué → il peut deviner le mot pour +2 points.
  Trois niveaux de difficulté : 1 Courant, 2 + Concepts, 3 Tout.
- **Dessin** : dessin collectif en direct, un trait par joueur, deux tours,
  dessin visible pendant le vote. Trait involontaire (en faisant défiler
  l'écran…) ? Bouton « 🧽 Effacer mon trait » pendant son tour, avant de
  valider « Trait terminé » : l'effacement est diffusé à tous en direct.
- **Qui a menti ?** : tous répondent à la même question, sauf le menteur qui
  en reçoit une autre sans le savoir. Réponses affichées mélangées, puis vote.

Plus : **chat texte** intégré à la partie, **vocal** de groupe (micro, voyant
« qui parle »), scores cumulés, règles pas à pas
dans l'application (« 📖 Comment ça marche ? »).

L'hôte crée une partie, partage le code ou le lien sur WhatsApp, et tout le
monde rejoint.

## Mettre à jour le jeu (déjà en ligne)

1. Sur GitHub, ouvre le dépôt `jeu-imposteur`.
2. Remplace les 5 fichiers par ceux-ci : `server.js`, `data.js`, `index.html`,
   `package.json`, `README.md` (bouton « Add file » → « Upload files », puis
   « Commit changes »). Sur téléphone, les fichiers plats passent sans dossier.
3. Render redéploie tout seul en quelques minutes. Rien d'autre à toucher :
   Build `npm install`, Start `npm start`, offre Free.

## Première mise en ligne (rappel)

1. Compte gratuit sur [Render](https://render.com) (inscription avec GitHub =
   le plus simple).
2. Code déposé sur GitHub (dépôt `jeu-imposteur`, fichiers à la racine).
3. Render : **New → Web Service** → dépôt `jeu-imposteur` → Build
   `npm install`, Start `npm start`, Instance **Free** → **Create**.
   Render demande une carte même en gratuit (vérification) ; avec l'offre
   0 $, rien n'est facturé.
4. L'adresse du jeu s'affiche en haut du service Render
   (`https://….onrender.com`) : c'est ce lien qu'on partage sur WhatsApp.
   ⚠️ Vérifie bien cette adresse dans ton tableau de bord Render : si le nom
   `jeu-imposteur` était déjà pris, Render a ajouté un suffixe à l'adresse.

## Bon à savoir

- **Premier clic lent** : en gratuit, le serveur « s'endort » sans joueur.
  Le premier qui ouvre le lien attend 30 à 60 secondes. Ouvre le lien
  quelques minutes avant la partie.
- **Vocal** : il fonctionne en direct entre téléphones (WebRTC). Sur certains
  réseaux (4G stricte, Wi-Fi d'entreprise…), le son peut ne pas passer :
  le chat écrit prend le relais, le jeu reste 100 % jouable sans vocal.
- **Parties en mémoire** : si le serveur redémarre, les parties en cours
  disparaissent. On en recrée une en dix secondes.
- **Un joueur absent bloque la manche ?** L'hôte a un bouton « ⏭ débloquer »
  pour passer un tour ou clore votes et réponses.
- **Quitter / repartir de zéro** : bouton « 🚪 Quitter la partie » en bas de
  l'écran (salon et manche). On revient à l'accueil, libre de créer ou
  rejoindre une autre partie. Si on rouvre le lien du jeu sans code, l'accueil
  propose « Reprendre la partie XXXX » ou « Nouvelle partie » — plus de
  reconnexion forcée dans l'ancienne partie. La reprise automatique ne se fait
  que via le lien d'invitation de sa propre partie. Si la partie a expiré
  (serveur redémarré), l'accueil s'affiche proprement avec un message.
  Si l'hôte quitte, le rôle passe au joueur suivant ; si l'imposteur quitte
  en pleine manche, la manche est annulée et tout le monde revient au salon.

## Lancer en local (pour tester)

Il faut [Node.js](https://nodejs.org) ≥ 18. Puis, dans ce dossier :

```bash
npm install
npm start
```

Ouvre http://localhost:3000 (plusieurs fenêtres / navigation privée pour
simuler plusieurs joueurs).

## Technique

- Node.js + Express + Socket.IO, aucune base de données (parties en mémoire,
  nettoyées après 6 h d'inactivité), écoute sur `process.env.PORT`.
- Le mot secret et l'identité de l'imposteur ne sont jamais envoyés aux
  téléphones qui ne doivent pas les connaître (état personnalisé par joueur).
- Vocal : WebRTC en mesh, signalisation via Socket.IO, STUN public Google,
  pas de serveur TURN (d'où la limite sur certains réseaux).
- Catégories familiales génériques uniquement.
