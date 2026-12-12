# 🎭 Salle de jeux — Imposteur, Quizz, Téléphone arabe, Petit bac

© SPEUAK

Jeux de soirée pour 2 à 12 joueurs, chacun sur son téléphone, où qu'il soit.
Quatre jeux, jouables entièrement à distance, sans se parler de vive voix :

## 🎭 L'imposteur (3 à 12 joueurs)

- **Mot secret** : tous connaissent le mot sauf l'imposteur (qui ne voit que la
  catégorie). Indices écrits à tour de rôle, affichés à tous, puis vote secret.
  Imposteur démasqué → il peut deviner le mot pour +2 points.
  **1 054 mots en 16 catégories familiales** (animaux, nourriture, métiers,
  lieux, objets, sport, cinéma, nature, transports, école, musique, maison,
  vêtements, fêtes, jouets et jeux, corps humain).
  Trois niveaux de difficulté : 1 Courant, 2 + Concepts, 3 Tout.
- **Dessin** : dessin collectif en direct, un trait par joueur, deux tours,
  dessin visible pendant le vote (342 sujets dessinables). Trait involontaire
  (en faisant défiler l'écran…) ? Bouton « 🧽 Effacer mon trait » pendant son
  tour, avant de valider « Trait terminé ».
- **Qui a menti ?** : tous répondent à la même question, sauf le menteur qui
  en reçoit une autre sans le savoir (76 paires de questions).
  Réponses affichées mélangées, puis vote.

## 🧠 Le quizz (2 à 12 joueurs)

Culture générale en famille : **126 questions** en 7 catégories (histoire,
géographie, sciences, cinéma et musique, sport, nature, vie quotidienne).
Tout le monde répond en même temps, 4 choix, **20 secondes par question**.
Bonne réponse : 100 points + bonus de rapidité jusqu'à 100 points.
Classement après chaque question, podium final. L'hôte choisit 5, 10 ou
15 questions.

## 📞 Le téléphone arabe dessiné (3 à 12 joueurs)

Chacun écrit une phrase de départ. Elle part chez un autre joueur qui la
**dessine**, le dessin part chez un troisième qui **décrit** ce qu'il voit,
puis on redessine, on réécrit… jusqu'à ce que tout le monde ait contribué à
chaque chaîne. Révélation chaîne par chaîne, étape par étape : fous rires
garantis. 2 minutes par étape, l'hôte peut clore une étape (⏭) si quelqu'un
est absent.

## 🔤 Le petit bac (2 à 12 joueurs)

Une lettre tirée au sort, **6 catégories** (prénom, animal, pays ou ville,
métier, objet, aliment), **90 secondes** pour remplir sa grille.
Réponse unique = 10 points, même réponse qu'un autre = 5 points,
vide ou mauvaise lettre = 0. L'hôte choisit 3 ou 5 manches, podium final.

Plus, dans tous les jeux : **chat texte** intégré à la partie, **vocal** de
groupe (micro, voyant « qui parle »), scores cumulés, règles pas à pas
dans l'application (« 📖 Comment ça marche ? »), bouton
« 🚪 Quitter la partie » et reprise proposée (jamais forcée) à la réouverture
du lien.

L'hôte crée une partie, partage le code ou le lien sur WhatsApp, tout le
monde rejoint, puis l'hôte choisit le jeu et ses options dans le salon.

## Mettre à jour le jeu (déjà en ligne)

1. Sur GitHub, ouvre le dépôt du jeu.
2. Remplace les 5 fichiers par ceux-ci : `server.js`, `data.js`, `index.html`,
   `package.json`, `README.md` (bouton « Add file » → « Upload files », puis
   « Commit changes »). Sur téléphone, les fichiers plats passent sans dossier.
3. Render redéploie tout seul en quelques minutes. Rien d'autre à toucher :
   Build `npm install`, Start `npm start`, offre Free.

## Première mise en ligne (rappel)

1. Compte gratuit sur [Render](https://render.com) (inscription avec GitHub =
   le plus simple).
2. Code déposé sur GitHub (fichiers à la racine du dépôt).
3. Render : **New → Web Service** → le dépôt → Build `npm install`,
   Start `npm start`, Instance **Free** → **Create**.
   Render demande une carte même en gratuit (vérification) ; avec l'offre
   0 $, rien n'est facturé.
4. L'adresse du jeu s'affiche en haut du service Render
   (`https://….onrender.com`) : c'est ce lien qu'on partage sur WhatsApp.
   ⚠️ Vérifie bien cette adresse dans ton tableau de bord Render : si le nom
   du service était déjà pris, Render a ajouté un suffixe à l'adresse.

## Bon à savoir

- **Premier clic lent** : en gratuit, le serveur « s'endort » sans joueur.
  Le premier qui ouvre le lien attend 30 à 60 secondes. Ouvre le lien
  quelques minutes avant la partie.
- **Vocal** : il fonctionne en direct entre téléphones (WebRTC). Sur certains
  réseaux (4G stricte, Wi-Fi d'entreprise…), le son peut ne pas passer :
  le chat écrit prend le relais, les jeux restent 100 % jouables sans vocal.
- **Parties en mémoire** : si le serveur redémarre, les parties en cours
  disparaissent. On en recrée une en dix secondes.
- **Un joueur absent bloque la manche ?** L'hôte a un bouton « ⏭ » pour
  passer un tour, clore les réponses, une question de quizz, une manche de
  petit bac ou une étape du téléphone arabe. Les minuteurs (quizz, petit
  bac, téléphone arabe) clôturent aussi tout seuls.
- **Quitter / repartir de zéro** : bouton « 🚪 Quitter la partie » en bas de
  l'écran. Si on rouvre le lien sans code, l'accueil propose « Reprendre la
  partie XXXX » ou « Nouvelle partie ». Si l'hôte quitte, le rôle passe au
  joueur suivant ; si l'imposteur quitte en pleine manche, la manche est
  annulée ; un départ pendant le téléphone arabe annule la partie en cours
  (retour au salon) pour ne pas casser les chaînes.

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
- Le mot secret, l'identité de l'imposteur et la bonne réponse du quizz ne
  sont jamais envoyés aux téléphones qui ne doivent pas les connaître
  (état personnalisé par joueur). Les dessins du téléphone arabe restent
  privés jusqu'à la révélation.
- Vocal : WebRTC en mesh, signalisation via Socket.IO, STUN public Google,
  pas de serveur TURN (d'où la limite sur certains réseaux).
- Catégories familiales génériques uniquement.
