import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { Link, Navigate, useParams } from "react-router-dom";
import { api } from "../api/endpoints";
import { backdropUrl, logoUrl } from "../api/images";
import type { ImageAsset } from "../api/tmdbTypes";
import SectionNav from "../components/SectionNav";
import TmdbImage from "../components/TmdbImage";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import { pickTitleLogo } from "../utils/artwork";
import { EASE_OUT, listContainer, listItem } from "../utils/motion";

interface GuideEntry {
  term: string;
  definition: string;
  characteristics?: string;
  subgenres?: string;
  subgenreLabel?: string;
  example?: string;
}

interface GuideTitle {
  id: number;
  title: string;
  kind?: "movie" | "tv";
}

interface GuideArtwork {
  backdropPath: string | null;
  logo: ImageAsset | null;
}

const ratings = [
  {
    code: "PG",
    name: "Parental Guidance Suggested",
    meaning: "Some material may not be suitable for children. Parents are encouraged to provide guidance.",
  },
  {
    code: "PG-13",
    name: "Parents Strongly Cautioned",
    meaning: "Some material may be inappropriate for children under 13. Parents are urged to be cautious.",
  },
  {
    code: "R",
    name: "Restricted",
    meaning: "Viewers under 17 must be accompanied by a parent or adult guardian.",
  },
  {
    code: "NC-17",
    name: "Adults Only",
    meaning: "No one aged 17 or younger is admitted.",
  },
];

const guideSections = [
  { id: "subtitle", label: "Subtitle" },
  { id: "ratings", label: "Ratings" },
  { id: "film-terms", label: "Film terms" },
  { id: "genres", label: "Genres" },
  { id: "timelines", label: "Timelines" },
  { id: "adaptations", label: "Adaptations" },
  { id: "tv-guide", label: "TV guide" },
  { id: "movie-experience", label: "Movie experience" },
];

const guideMediaByTerm: Partial<Record<string, GuideTitle>> = {
  Prequel: { id: 1893, title: "Star Wars: Episode I - The Phantom Menace" },
  Sequel: { id: 1891, title: "The Empire Strikes Back" },
  Midquel: { id: 13205, title: "Bambi II" },
  Interquel: { id: 330459, title: "Rogue One: A Star Wars Story" },
  "Spin-off": { id: 330459, title: "Rogue One: A Star Wars Story" },
  Reboot: { id: 272, title: "Batman Begins" },
  Remake: { id: 332562, title: "A Star Is Born" },
  Reimagining: { id: 278927, title: "The Jungle Book" },
  Revival: { id: 361743, title: "Top Gun: Maverick" },
  Crossover: { id: 6466, title: "Freddy vs. Jason" },
  "Standalone Film": { id: 546554, title: "Knives Out" },
  Anthology: { id: 537996, title: "The Ballad of Buster Scruggs" },
  Franchise: { id: 11, title: "Star Wars" },
  "Cinematic Universe": { id: 24428, title: "The Avengers" },
  "Shared Universe": { id: 24428, title: "The Avengers" },
  Canon: { id: 140607, title: "Star Wars: The Force Awakens" },
  Continuity: { id: 272, title: "Batman Begins" },
  Timeline: { id: 11, title: "Star Wars" },
  "Director's Cut": { id: 1495, title: "Kingdom of Heaven" },
  "Extended Cut": { id: 120, title: "The Lord of the Rings: The Fellowship of the Ring" },
  Action: { id: 245891, title: "John Wick" },
  Adventure: { id: 85, title: "Raiders of the Lost Ark" },
  Animation: { id: 129, title: "Spirited Away" },
  Comedy: { id: 137, title: "Groundhog Day" },
  Crime: { id: 238, title: "The Godfather" },
  Documentary: { id: 452832, title: "Free Solo" },
  Drama: { id: 376867, title: "Moonlight" },
  Fantasy: { id: 120, title: "The Lord of the Rings: The Fellowship of the Ring" },
  Horror: { id: 419430, title: "Get Out" },
  Mystery: { id: 546554, title: "Knives Out" },
  Romance: { id: 76, title: "Before Sunrise" },
  "Science Fiction": { id: 329865, title: "Arrival" },
  Thriller: { id: 273481, title: "Sicario" },
  Western: { id: 44129, title: "True Grit" },
  Musical: { id: 313369, title: "La La Land" },
  "Psychological Thriller": { id: 44214, title: "Black Swan" },
  "Dark Comedy": { id: 275, title: "Fargo" },
  Mockumentary: { id: 11031, title: "This Is Spinal Tap" },
  "Release Order": { id: 11, title: "Star Wars" },
  "Chronological Order": { id: 1771, title: "Captain America: The First Avenger" },
  "Narrative Timeline": { id: 240, title: "The Godfather Part II" },
  "Nonlinear Storytelling": { id: 680, title: "Pulp Fiction" },
  "Alternate Timeline": { id: 127585, title: "X-Men: Days of Future Past" },
  Multiverse: { id: 569094, title: "Spider-Man: Across the Spider-Verse" },
  "Film Adaptation": { id: 120, title: "The Lord of the Rings: The Fellowship of the Ring" },
  "Live-Action Adaptation": { id: 420817, title: "Aladdin" },
  "Animated Adaptation": { id: 4935, title: "Howl's Moving Castle" },
  "Novel Adaptation": { id: 438631, title: "Dune" },
  "Comic Book Adaptation": { id: 324857, title: "Spider-Man: Into the Spider-Verse" },
  "Video Game Adaptation": { id: 502356, title: "The Super Mario Bros. Movie" },
  "Remake Adaptation": { id: 332562, title: "A Star Is Born" },
  "Loose Adaptation": { id: 9603, title: "Clueless" },
  "Faithful Adaptation": { id: 4348, title: "Pride & Prejudice" },
  "Original Screenplay": { id: 419430, title: "Get Out" },
  "Limited Series": { id: 87739, title: "The Queen's Gambit", kind: "tv" },
  "Anthology Series": { id: 42009, title: "Black Mirror", kind: "tv" },
  Sitcom: { id: 2316, title: "The Office", kind: "tv" },
  "Serialized Series": { id: 1396, title: "Breaking Bad", kind: "tv" },
  "Extended Edition": { id: 120, title: "The Lord of the Rings: The Fellowship of the Ring" },
};

const guideArtworkCache = new Map<string, GuideArtwork | null>();
const guideArtworkRequests = new Map<string, Promise<GuideArtwork | null>>();

const terminologyGroups: Array<{ title: string; entries: GuideEntry[] }> = [
  {
    title: "Story connections",
    entries: [
      { term: "Prequel", definition: "A story set before the events of an earlier film, even if it was released later.", example: "The Star Wars prequel trilogy takes place before the original trilogy." },
      { term: "Sequel", definition: "A follow-up film whose story takes place after an earlier film.", example: "The Empire Strikes Back continues the story of A New Hope." },
      { term: "Midquel", definition: "A story that fills a gap within an existing story, sometimes between scenes in one film.", example: "Bambi II takes place during the events of the original Bambi." },
      { term: "Interquel", definition: "A film set between two installments in a story, often acting as a sequel to one and a prequel to another.", example: "Rogue One leads directly into the events of Star Wars: A New Hope." },
      { term: "Spin-off", definition: "A story branching from a franchise, usually focused on a different character, group, or part of its world.", example: "Rogue One follows a different group within the Star Wars universe." },
      { term: "Reboot", definition: "A new starting point that restarts a series or its continuity. It is not necessarily a retelling of one specific film.", example: "Batman Begins restarted the Batman film series with a new origin story." },
      { term: "Remake", definition: "A new film that retells the main story of an earlier film.", example: "A Star Is Born (2018) is one of several film versions of the same story." },
      { term: "Reimagining", definition: "A substantially reinterpreted take on an existing story, changing its style, setting, or approach.", example: "The Jungle Book (2016) reimagines the earlier animated film with a different visual approach." },
      { term: "Revival", definition: "A return to a series after a long break, often continuing its existing story rather than starting over.", example: "Top Gun: Maverick brought the series back with its original lead character." },
      { term: "Crossover", definition: "A story that brings characters or worlds from different series together.", example: "Freddy vs. Jason brings two horror-film characters into one story." },
      { term: "Standalone Film", definition: "A film that can be understood on its own without watching another installment first.", example: "Knives Out tells a complete mystery, even though it later received sequels." },
      { term: "Anthology", definition: "A film made up of separate stories or segments, often connected by a theme rather than one continuous plot.", example: "The Ballad of Buster Scruggs is a collection of separate Western stories." },
    ],
  },
  {
    title: "Story worlds and continuity",
    entries: [
      { term: "Franchise", definition: "A series of films connected by a shared world or brand. A franchise can include sequels, prequels, and spin-offs.", example: "Star Wars is a franchise with films, series, and other stories." },
      { term: "Cinematic Universe", definition: "A film franchise whose separate movies share characters, events, and an ongoing continuity.", example: "The Marvel Cinematic Universe connects stories across many films." },
      { term: "Shared Universe", definition: "A fictional world where separate characters or series can affect one another. The stories may span films, television, or other media.", example: "The MCU is both a cinematic universe and a shared universe." },
      { term: "Canon", definition: "Stories or events treated as part of a franchise's official continuity. What counts as canon can change when a franchise is rebooted.", example: "Lucasfilm distinguishes current Star Wars canon from the older Legends collection." },
      { term: "Non-Canon", definition: "A story that does not count as part of the main continuity, even if it uses official characters or settings.", example: "Many Star Wars Legends stories sit outside the current film continuity." },
      { term: "Continuity", definition: "The connected facts and events that a series treats as consistent from one story to another.", example: "A reboot may replace or revise the continuity of earlier films." },
      { term: "Timeline", definition: "The order of events inside a fictional world. It can differ from the order the films were released.", example: "A prequel can appear early in a character's timeline but arrive years later in theaters." },
    ],
  },
  {
    title: "Film versions and endings",
    entries: [
      { term: "Director's Cut", definition: "A version released as the director's preferred or approved edit. It may add, remove, or rearrange scenes, and is not always longer.", example: "Kingdom of Heaven has a well-known Director's Cut." },
      { term: "Extended Cut", definition: "A version that includes footage not in another released cut. Added scenes do not automatically make it the director's preferred version.", example: "The Lord of the Rings films have Extended Editions with additional footage." },
      { term: "Theatrical Cut", definition: "The version prepared for a cinema release. Later home or re-release versions may use a different edit.", example: "A home release may offer both the Theatrical Cut and an Extended Cut." },
      { term: "Alternate Ending", definition: "A different ending filmed or released instead of the ending used in the main version.", example: "Alternate endings are often included as bonus material on home releases." },
      { term: "Unrated Version", definition: "A version that was not given a rating by a ratings board such as the MPA. 'Unrated' is not itself an age rating and does not guarantee more adult content.", example: "Some home releases label an alternate edit as unrated." },
    ],
  },
];

const genres: GuideEntry[] = [
  { term: "Action", definition: "Physical conflict and movement drive much of the story.", characteristics: "Fights, stunts, chases, or rescue missions often move the plot forward.", subgenres: "Martial arts, spy, superhero, action comedy.", example: "John Wick" },
  { term: "Adventure", definition: "Characters travel into unfamiliar places or take on a major quest.", characteristics: "Exploration, obstacles, discoveries, and a journey are central.", subgenres: "Quest, survival, swashbuckler, expedition.", example: "Raiders of the Lost Ark" },
  { term: "Animation", definition: "A filmmaking technique using drawn, computer-generated, stop-motion, or other animated images. Animation can tell stories in any genre.", characteristics: "The images are created or manipulated frame by frame rather than captured entirely as live action.", subgenres: "2D animation, computer animation, stop-motion, anime.", subgenreLabel: "Common forms", example: "Spirited Away" },
  { term: "Comedy", definition: "The story is designed to make the audience laugh or find humor in its situations.", characteristics: "Comic timing, misunderstandings, wordplay, or satire are common.", subgenres: "Slapstick, romantic comedy, satire, buddy comedy.", example: "Groundhog Day" },
  { term: "Crime", definition: "The plot centers on crime, criminals, law enforcement, or the consequences of illegal acts.", characteristics: "Investigations, heists, rival groups, or courtroom cases may shape the story.", subgenres: "Heist, gangster, detective, caper, crime noir.", example: "The Godfather" },
  { term: "Documentary", definition: "A nonfiction film that documents real people, events, places, or issues.", characteristics: "It may use interviews, observation, archival material, or narration. Documentaries still make choices about what to show.", subgenres: "Nature, biography, investigative, observational, concert.", example: "Free Solo" },
  { term: "Drama", definition: "The story focuses on characters facing personal, social, or emotional conflicts.", characteristics: "Relationships, difficult choices, and character change usually matter more than spectacle.", subgenres: "Coming-of-age, historical, courtroom, family, period drama.", example: "Moonlight" },
  { term: "Fantasy", definition: "The story includes magic, mythical beings, or events that cannot be explained by ordinary reality.", characteristics: "It may take place in an invented world or bring the supernatural into the real one.", subgenres: "High fantasy, urban fantasy, fairy tale, sword and sorcery.", example: "The Lord of the Rings: The Fellowship of the Ring" },
  { term: "Horror", definition: "The film aims to create fear, dread, or unease.", characteristics: "A threat, suspense, disturbing imagery, or the unknown puts characters and viewers on edge.", subgenres: "Supernatural, slasher, body horror, folk horror, creature feature.", example: "Get Out" },
  { term: "Mystery", definition: "The audience follows a question, secret, or unexplained event as clues are revealed.", characteristics: "Investigation and deduction lead toward an explanation or reveal.", subgenres: "Whodunit, detective, locked-room, cozy mystery.", example: "Knives Out" },
  { term: "Romance", definition: "A romantic relationship is central to the characters' choices and the story's outcome.", characteristics: "The relationship develops through attraction, conflict, commitment, or separation.", subgenres: "Romantic comedy, historical romance, tragic romance, romantic drama.", example: "Before Sunrise" },
  { term: "Science Fiction", definition: "The story explores imagined science, technology, space, or social change.", characteristics: "It asks how a speculative idea could affect people or society.", subgenres: "Space opera, cyberpunk, dystopian, time travel, first contact.", example: "Arrival" },
  { term: "Thriller", definition: "Suspense and danger keep the characters under pressure and the audience anticipating what happens next.", characteristics: "Threats, pursuit, urgent choices, and reversals are common.", subgenres: "Psychological, political, legal, spy, action thriller.", example: "Sicario" },
  { term: "Western", definition: "A story uses the people, conflicts, and settings associated with the American frontier, often in the 19th century.", characteristics: "Frontier life, law and order, land, survival, or clashes between communities may be central.", subgenres: "Revisionist Western, spaghetti Western, contemporary Western.", example: "True Grit (2010)" },
  { term: "Musical", definition: "Songs or dance are an important part of how the story is told.", characteristics: "Numbers may reveal feelings, move the plot forward, or show characters performing.", subgenres: "Backstage musical, jukebox musical, stage adaptation, animated musical.", example: "La La Land" },
  { term: "Psychological Thriller", definition: "A thriller built around pressure on a character's perception, trust, or sense of control.", characteristics: "Uncertainty, manipulation, obsession, or paranoia can make it hard to know what is happening.", subgenres: "Paranoia thriller, domestic thriller, unreliable-narrator thriller.", example: "Black Swan" },
  { term: "Dark Comedy", definition: "A comedy that finds humor in serious, grim, or uncomfortable subjects.", characteristics: "Irony and satire create humor without making the subject matter light.", subgenres: "Crime comedy, political satire, tragicomedy.", example: "Fargo (1996)" },
  { term: "Mockumentary", definition: "A fictional story presented in the style of a documentary.", characteristics: "It may use interviews, handheld camerawork, or on-camera explanations to imitate nonfiction.", subgenres: "Comedy mockumentary, fictional music documentary.", example: "This Is Spinal Tap" },
];

const timelineTerms: GuideEntry[] = [
  { term: "Release Order", definition: "Watch films in the order they were first released. This preserves the reveals and references audiences encountered at the time.", example: "The original Star Wars trilogy was released before the prequel trilogy." },
  { term: "Chronological Order", definition: "Watch films by the time their main events happen inside the story, not by release date.", example: "Captain America: The First Avenger was released after Iron Man, but its main story takes place earlier." },
  { term: "Narrative Timeline", definition: "The sequence of events as the story presents them to the audience. A film may move back and forth in time.", example: "The Godfather Part II interweaves events from different periods." },
  { term: "Nonlinear Storytelling", definition: "A story told out of chronological order, using jumps between different points in time.", example: "Pulp Fiction presents its connected stories in a nonlinear order." },
  { term: "Flashback", definition: "A scene that moves from the current point in the story to an earlier event.", example: "A character may remember an earlier event that explains a present-day decision." },
  { term: "Flashforward", definition: "A scene that jumps ahead to a later event before the story returns to an earlier point.", example: "A film may show a glimpse of a future outcome before explaining how it happened." },
  { term: "Alternate Timeline", definition: "A branch of events created when a different choice or event changes what happens next.", example: "In X-Men: Days of Future Past, events in 1973 alter the future shown in the film." },
  { term: "Multiverse", definition: "A story concept involving multiple distinct universes or realities, which may have different versions of characters and events.", example: "Spider-Man: Across the Spider-Verse follows characters from different universes." },
];

const adaptations: GuideEntry[] = [
  { term: "Film Adaptation", definition: "A movie that turns an existing story or work into a film. It may preserve, condense, or change its source.", example: "The Lord of the Rings films adapt J.R.R. Tolkien's novels." },
  { term: "Live-Action Adaptation", definition: "An adaptation made mainly with filmed performers and physical or digital sets, rather than animated characters throughout.", example: "Aladdin (2019) adapts the earlier animated film with live-action performers and visual effects." },
  { term: "Animated Adaptation", definition: "An adaptation told mainly through animation, which can create images and worlds in ways live action cannot.", example: "Howl's Moving Castle adapts a novel as an animated film." },
  { term: "Novel Adaptation", definition: "A film based on a novel. The screenplay often has to condense inner thoughts, events, and subplots into screen time.", example: "Dune (2021) adapts Frank Herbert's novel." },
  { term: "Comic Book Adaptation", definition: "A film based on a comic book or graphic novel. It may draw on one story arc or combine material from several.", example: "Spider-Man: Into the Spider-Verse draws on Marvel's Spider-Man comics." },
  { term: "Video Game Adaptation", definition: "A film based on a video game. The movie may change characters, events, or gameplay into a story for the screen.", example: "The Super Mario Bros. Movie (2023) is based on Nintendo's game series." },
  { term: "Remake Adaptation", definition: "A new film version of an earlier film, usually retelling its central story with a new cast or approach.", example: "A Star Is Born (2018) remakes a story previously filmed several times." },
  { term: "Loose Adaptation", definition: "A film that keeps a source's basic idea, characters, or themes while changing much of its plot or setting.", example: "Clueless reworks Jane Austen's Emma as a modern teen comedy." },
  { term: "Faithful Adaptation", definition: "An adaptation that tries to retain the source's main characters, events, and themes. It still makes choices to fit the film medium.", example: "Pride & Prejudice (2005) keeps the novel's central characters and relationship while condensing events." },
  { term: "Original Screenplay", definition: "A screenplay written for the screen rather than adapted from a specific earlier story. It can still be inspired by real events or research.", example: "Get Out was written directly for the screen by Jordan Peele." },
];

const tvTerms: GuideEntry[] = [
  { term: "TV Series", definition: "A program released in episodes, usually with recurring characters, a format, or a continuing story.", example: "A series may tell one story across seasons or reset its story each episode." },
  { term: "Miniseries", definition: "A short series planned to tell a complete story in a limited number of episodes.", example: "A miniseries usually has a defined ending rather than an open-ended run." },
  { term: "Limited Series", definition: "A series announced or produced for a finite run. In everyday use, it often overlaps with 'miniseries.'", example: "The Queen's Gambit was released as a limited series." },
  { term: "Anthology Series", definition: "A series where episodes or seasons tell separate stories, often with new characters or casts.", example: "Black Mirror tells a different story in each episode." },
  { term: "Sitcom", definition: "A situation comedy built around a recurring group of characters and familiar settings.", example: "The Office uses workplace relationships as the basis for recurring comedy." },
  { term: "Procedural Series", definition: "A series organized around a recurring process, such as solving a case or handling a medical emergency.", example: "Many crime procedurals resolve a new investigation in each episode." },
  { term: "Episodic Series", definition: "A series where most episodes have a self-contained story, even if characters and relationships continue across the run.", example: "A viewer can often understand one episode without watching every earlier one." },
  { term: "Serialized Series", definition: "A series where the main plot develops across multiple episodes, so viewing them in order matters.", example: "Breaking Bad builds its story across episodes and seasons." },
  { term: "Season", definition: "A group of episodes released as one production or release cycle. Some series use 'series' instead of 'season.'", example: "A season may contain a fixed episode count or vary from year to year." },
  { term: "Episode", definition: "One installment of a television series.", example: "Episodes may be self-contained or continue a longer plot." },
  { term: "Pilot Episode", definition: "An early episode made to introduce a series and demonstrate its format. It may differ from later episodes.", example: "A pilot can be revised or reshot before a network orders a full season." },
  { term: "Season Finale", definition: "The final episode of a season. It may resolve that season's story or leave a hook for the next one.", example: "A season finale is not necessarily the end of the series." },
  { term: "Series Finale", definition: "The final episode intended to close the series as a whole.", example: "A show canceled before a planned ending may not get a series finale." },
  { term: "Midseason Premiere", definition: "The first episode released after a series returns from a break within its season.", example: "A season split into two release periods may have a midseason premiere." },
  { term: "Midseason Finale", definition: "The last episode released before a planned break in the middle of a season.", example: "It may end on a cliffhanger before the show pauses." },
  { term: "Renewal", definition: "A decision to order more episodes or another season.", example: "A renewal confirms more production, but not always a release date." },
  { term: "Cancellation", definition: "A decision not to continue a series with more episodes. Existing episodes may remain available.", example: "A canceled series may end without resolving every story thread." },
  { term: "Hiatus", definition: "A temporary pause in production or release. It does not by itself mean the series is canceled.", example: "A show may take a scheduled break and return later." },
];

const experienceTerms: GuideEntry[] = [
  { term: "IMAX", definition: "A branded large-screen cinema presentation with IMAX projection and sound systems.", characteristics: "The screen, projection setup, image framing, and movie presentation vary by venue and title. An IMAX screening does not mean every scene fills the full screen.", example: "Check the specific theater and showtime for its IMAX setup." },
  { term: "IMAX with Laser", definition: "An IMAX presentation using IMAX's laser projection system.", characteristics: "It is a projection format, not a separate story format. The exact screen and presentation depend on the theater.", example: "A theater listing should say whether its IMAX auditorium uses Laser." },
  { term: "3D", definition: "A presentation designed to create a sense of depth from two slightly different images shown to each eye.", characteristics: "Most screenings use glasses. The effect depends on the film, projection, and theater setup.", example: "Some movies are filmed or composed for 3D; others are converted after filming." },
  { term: "4DX", definition: "A theater experience that pairs the movie with motion seats and timed environmental effects.", characteristics: "Effects can include seat movement, vibration, wind, water, or scent. Available effects and intensity vary by theater and film.", example: "It adds physical effects to the screening, not extra story scenes." },
  { term: "Dolby Cinema", definition: "A branded theater experience combining Dolby Vision picture presentation with Dolby Atmos sound in participating auditoriums.", characteristics: "The exact equipment and presentation are specific to the venue and film.", example: "Look for a Dolby Cinema listing, not only a Dolby Atmos audio label." },
  { term: "Dolby Atmos", definition: "An audio format that lets a mix place sounds around the audience, including overhead, in equipped theaters.", characteristics: "What you hear depends on the movie's sound mix and the theater's speaker setup.", example: "A movie can have an Atmos mix even when the theater is not branded Dolby Cinema." },
  { term: "ScreenX", definition: "A cinema format that extends selected parts of a film onto the side walls of the auditorium.", characteristics: "The side images appear during selected scenes, not necessarily throughout the whole movie.", example: "The main screen remains in front while side projections widen some sequences." },
  { term: "Aspect Ratio", definition: "The proportion of an image's width to its height.", characteristics: "It affects how a film is framed on a screen. Black bars may appear when the film and screen have different shapes.", example: "A movie can change aspect ratio between scenes." },
  { term: "Post-Credit Scene", definition: "A general name for an extra scene shown during or after the end credits.", characteristics: "It may tease another story, add a joke, or provide an epilogue. Not every film has one.", example: "Check whether a listing says to stay through the credits." },
  { term: "Mid-Credit Scene", definition: "An extra scene shown before the credits have fully finished.", characteristics: "It appears within the credit roll, so the remaining credits continue afterward.", example: "It is one type of post-credit scene." },
  { term: "After-Credits Scene", definition: "An extra scene shown after the full credit roll has ended.", characteristics: "It is also called an end-credit scene and is another type of post-credit scene.", example: "The theater may already be turning on its lights, so wait if you want to catch it." },
  { term: "Director's Cut", definition: "A released edit presented as the director's preferred or approved version. It may be longer, shorter, or simply different.", example: "See Film Versions and Endings in Movie Terminology for how it differs from an Extended Cut." },
  { term: "Extended Edition", definition: "A release that adds footage compared with another version. 'Extended Edition' is a release label, not a guarantee of a director's preferred edit.", example: "The Lord of the Rings has theatrical and Extended Edition releases." },
];

function loadGuideArtwork(media: GuideTitle): Promise<GuideArtwork | null> {
  const key = `${media.kind ?? "movie"}:${media.id}`;
  if (guideArtworkCache.has(key)) return Promise.resolve(guideArtworkCache.get(key) ?? null);
  const currentRequest = guideArtworkRequests.get(key);
  if (currentRequest) return currentRequest;

  const request = (media.kind === "tv" ? api.tvHero(media.id) : api.movieHero(media.id))
    .then((result) => result.ok
      ? { backdropPath: result.data.backdrop_path, logo: pickTitleLogo(result.data.images?.logos) }
      : null)
    .catch(() => null)
    .then((artwork) => {
      guideArtworkCache.set(key, artwork);
      return artwork;
    })
    .finally(() => guideArtworkRequests.delete(key));
  guideArtworkRequests.set(key, request);
  return request;
}

function GuideTitleCard({ media }: { media: GuideTitle }) {
  const key = `${media.kind ?? "movie"}:${media.id}`;
  const linkRef = useRef<HTMLAnchorElement>(null);
  const [artwork, setArtwork] = useState<GuideArtwork | null>(() => guideArtworkCache.get(key) ?? null);
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let observer: IntersectionObserver | null = null;
    const load = () => {
      observer?.disconnect();
      observer = null;
      void loadGuideArtwork(media).then((result) => {
        if (active) setArtwork(result);
      });
    };
    const target = linkRef.current;
    if (!target) return;

    if ("IntersectionObserver" in window) {
      observer = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) load();
      }, { rootMargin: "320px" });
      observer.observe(target);
    } else {
      load();
    }

    return () => {
      active = false;
      observer?.disconnect();
    };
  }, [media]);

  const titleLogoUrl = artwork?.logo && !logoFailed ? logoUrl(artwork.logo.file_path) : null;
  const href = media.kind === "tv" ? `/series/${media.id}` : `/movie/${media.id}`;

  return (
    <Link
      ref={linkRef}
      to={href}
      aria-label={`Open ${media.title} details`}
      className="group mt-3 block overflow-hidden rounded-card ring-1 ring-paper/10 transition hover:ring-paper/30 focus-visible:-translate-y-0.5"
    >
      <div className="relative isolate aspect-video bg-dusk">
        {artwork?.backdropPath && (
          <TmdbImage
            kind="backdrop"
            fill
            src={backdropUrl(artwork.backdropPath)}
            alt=""
            className="absolute inset-0"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-night/95 via-night/15 to-transparent" />
        {titleLogoUrl && artwork?.logo ? (
          <img
            src={titleLogoUrl}
            alt=""
            aria-hidden="true"
            width={artwork.logo.width}
            height={artwork.logo.height}
            loading="lazy"
            decoding="async"
            onError={() => setLogoFailed(true)}
            className="absolute bottom-3 left-3 max-h-[34%] max-w-[86%] object-contain object-left-bottom drop-shadow-lg sm:bottom-4 sm:left-4"
          />
        ) : (
          <span className="absolute inset-x-3 bottom-3 line-clamp-2 font-display text-base font-bold text-paper drop-shadow-lg sm:inset-x-4 sm:bottom-4 sm:text-lg">
            {media.title}
          </span>
        )}
      </div>
    </Link>
  );
}

function GuideCards({ entries, headingLevel = 3 }: { entries: GuideEntry[]; headingLevel?: 3 | 4 }) {
  const EntryHeading = headingLevel === 4 ? "h4" : "h3";

  return (
    <motion.div
      variants={listContainer}
      initial="hidden"
      whileInView="show"
      viewport={{ once: true, amount: "some" }}
      className="mt-3 grid min-w-0 gap-2.5 sm:grid-cols-2 lg:grid-cols-3"
    >
      {entries.map(({ term, definition, characteristics, subgenres, subgenreLabel, example }, index) => {
        const media = guideMediaByTerm[term];
        return (
          <motion.article
            key={term}
            variants={listItem}
            custom={index}
            className="panel min-w-0 p-3 sm:p-4"
          >
            <EntryHeading className="font-display text-lg font-bold text-paper">{term}</EntryHeading>
            <p className="mt-2 text-sm leading-relaxed text-mist">{definition}</p>
            {characteristics && (
              <p className="mt-2 text-sm leading-relaxed text-mist">
                <span className="font-semibold text-paper">What to expect: </span>{characteristics}
              </p>
            )}
            {subgenres && (
              <p className="mt-2 text-sm leading-relaxed text-mist">
                <span className="font-semibold text-paper">{subgenreLabel ?? "Common subgenres"}: </span>{subgenres}
              </p>
            )}
            {example && (
              <p className="mt-2 text-sm leading-relaxed text-mist">
                <span className="font-semibold text-paper">Example: </span><span className="text-paper">{example}</span>
              </p>
            )}
            {media && <GuideTitleCard media={media} />}
          </motion.article>
        );
      })}
    </motion.div>
  );
}

export default function Guide() {
  const { section } = useParams<{ section?: string }>();
  const selectedSection = guideSections.some((item) => item.id === section)
    ? section!
    : guideSections[0].id;
  useDocumentTitle("Guide");

  if (section && !guideSections.some((item) => item.id === section)) {
    return <Navigate to="/guide/subtitle" replace />;
  }

  return (
    <main className="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
      <header className="max-w-3xl py-6 sm:py-8">
        <h1 className="font-display text-2xl font-extrabold tracking-tight sm:text-4xl">Viewing guide</h1>
      </header>

      <SectionNav items={guideSections} label="Guide categories" currentId={selectedSection} flushOnMobile />

      <motion.div
        key={selectedSection}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: EASE_OUT }}
      >
      {selectedSection === "subtitle" && (
        <section aria-labelledby="subtitles-title" className="py-6 sm:py-8">
          <h2 id="subtitles-title" className="font-display text-xl font-bold sm:text-2xl">Indonesian subtitles</h2>
          <ol className="mt-3 space-y-2">
            <li className="flex gap-2 leading-relaxed text-mist">
              <span className="font-semibold text-clixText">1.</span>
              <span>Start with the default server, then open the subtitle or CC menu in the player.</span>
            </li>
            <li className="flex gap-2 leading-relaxed text-mist">
              <span className="font-semibold text-clixText">2.</span>
              <span>If Indonesian is listed, select it. If the default server, such as MovieJoy, already has Indonesian subtitles, there is no need to switch servers.</span>
            </li>
            <li className="flex gap-2 leading-relaxed text-mist">
              <span className="font-semibold text-clixText">3.</span>
              <span>If Indonesian is not available, try switching to Wmovies or 7movies, then check the subtitle menu again.</span>
            </li>
          </ol>
          <p className="mt-3 text-sm leading-relaxed text-mist">
            Available servers and subtitles vary by title and player.
          </p>
        </section>
      )}

      {selectedSection === "ratings" && <section id="ratings" aria-labelledby="rating-title" className="py-6 sm:py-8">
        <p className="text-sm font-semibold text-clixText">01</p>
        <h2 id="rating-title" className="mt-1 font-display text-xl font-bold sm:text-2xl">Movie Ratings Guide</h2>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-mist">
          These are U.S. MPA certification codes shown by TMDB. The age guidance may differ in other countries. TMDB provides the codes as text, not as rating-logo image files.
        </p>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {ratings.map(({ code, name, meaning }) => (
            <article key={code} className="panel flex min-w-0 gap-3 p-3 sm:p-4">
              <span className="flex h-12 min-w-16 shrink-0 items-center justify-center border-2 border-paper bg-paper px-2 font-display text-sm font-extrabold text-night">
                {code}
              </span>
              <div className="min-w-0">
                <h3 className="font-semibold text-paper">{code} · {name}</h3>
                <p className="mt-1 text-sm leading-relaxed text-mist">{meaning}</p>
              </div>
            </article>
          ))}
        </div>
      </section>}

      {selectedSection === "film-terms" && <section id="film-terms" aria-labelledby="terms-title" className="py-6 sm:py-8">
        <p className="text-sm font-semibold text-clixText">02</p>
        <h2 id="terms-title" className="mt-1 font-display text-xl font-bold sm:text-2xl">Movie Terminology</h2>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-mist">
          These terms describe how films connect, how fictional worlds fit together, and why different releases of one movie may not match.
        </p>
        {terminologyGroups.map((group) => (
          <div key={group.title} className="mt-5">
            <h3 className="font-display text-xl font-bold">{group.title}</h3>
            <GuideCards entries={group.entries} headingLevel={4} />
          </div>
        ))}
      </section>}

      {selectedSection === "genres" && <section id="genres" aria-labelledby="genres-title" className="py-6 sm:py-8">
        <p className="text-sm font-semibold text-clixText">03</p>
        <h2 id="genres-title" className="mt-1 font-display text-xl font-bold sm:text-2xl">Movie Genres Guide</h2>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-mist">
          A genre describes a story's style or subject. Films often combine genres, so one movie can be an action comedy, a science-fiction thriller, or both.
        </p>
        <GuideCards entries={genres} />
      </section>}

      {selectedSection === "timelines" && <section id="timelines" aria-labelledby="timelines-title" className="py-6 sm:py-8">
        <p className="text-sm font-semibold text-clixText">04</p>
        <h2 id="timelines-title" className="mt-1 font-display text-xl font-bold sm:text-2xl">Movie Timeline Guide</h2>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-mist">
          A franchise's release order and in-story order can be different. Release order shows how the audience first encountered the story; chronological order follows when events happen inside its world.
        </p>
        <GuideCards entries={timelineTerms} />
        <aside className="panel mt-4 p-3 sm:p-4">
          <h3 className="font-display text-lg font-bold">Three franchise examples</h3>
          <ul className="mt-2 space-y-2 text-sm leading-relaxed text-mist">
            <li><span className="font-semibold text-paper">Star Wars:</span> The original trilogy was released before Episodes I to III, even though those prequels are set earlier. Release order starts with the original films; chronological order starts with Episode I.</li>
            <li><span className="font-semibold text-paper">Marvel Cinematic Universe:</span> Iron Man reached theaters before Captain America: The First Avenger, but Captain America's main story is set during World War II. Release order and in-world chronology therefore start differently.</li>
            <li><span className="font-semibold text-paper">X-Men:</span> Days of Future Past moves between a future and 1973. The characters' actions change later events, creating a different branch of the series' continuity.</li>
          </ul>
          <div className="mt-3 max-w-sm">
            <GuideTitleCard media={{ id: 1726, title: "Iron Man" }} />
          </div>
          <p className="mt-3 text-sm leading-relaxed text-mist">
            For a first watch, release order preserves the original reveals. Chronological order is useful when you want to follow the in-world timeline, but a franchise may contain contradictions or alternate branches.
          </p>
        </aside>
      </section>}

      {selectedSection === "adaptations" && <section id="adaptations" aria-labelledby="adaptations-title" className="py-6 sm:py-8">
        <p className="text-sm font-semibold text-clixText">05</p>
        <h2 id="adaptations-title" className="mt-1 font-display text-xl font-bold sm:text-2xl">Movie Adaptation Guide</h2>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-mist">
          Adaptations move stories between formats. A film may keep its source's central idea while changing its events, characters, or ending to fit the screen.
        </p>
        <GuideCards entries={adaptations} />
      </section>}

      {selectedSection === "tv-guide" && <section id="tv-guide" aria-labelledby="tv-title" className="py-6 sm:py-8">
        <p className="text-sm font-semibold text-clixText">06</p>
        <h2 id="tv-title" className="mt-1 font-display text-xl font-bold sm:text-2xl">TV Series Guide</h2>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-mist">
          Series listings use terms for how episodes are released, how stories continue, and whether a show is expected to return.
        </p>
        <GuideCards entries={tvTerms} />
      </section>}

      {selectedSection === "movie-experience" && <section id="movie-experience" aria-labelledby="experience-title" className="py-6 sm:py-8">
        <p className="text-sm font-semibold text-clixText">07</p>
        <h2 id="experience-title" className="mt-1 font-display text-xl font-bold sm:text-2xl">Movie Experience Guide</h2>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-mist">
          Cinema labels describe how a movie is presented, not whether every theater or title uses the format in exactly the same way. Check the specific screening details before booking.
        </p>
        <GuideCards entries={experienceTerms} />
      </section>}
      </motion.div>
    </main>
  );
}
