// The courts a match can be played on: two for each game. Plain data with no drawing and no physics, so the home screen,
// the room function's tests and the games all read the same list. The first court of each game is the default.
//
// What a court changes: the ball physics (sims/bocce/court.js and sims/croquet/course.js keep a surface for each court id)
// and the yard drawn round it (scene.js for the first court, scene-turf.js for the beach club).

/** @typedef {{id:string, name:string, surface:string, pace:string, blurb:string}} Court */

/** @type {{bocce: Court[], croquet: Court[]}} */
export const COURTS = {
  bocce: [
    { id: 'shell', name: 'The shell court', surface: 'Crushed oyster shell on packed clay', pace: 'Slow',
      blurb: 'Golden hour in the garden. The shell grips: a lob bites and stops, a roll dies quickly, the cedar boards soak up a bank.' },
    { id: 'turf', name: 'The beach club', surface: '1/8 in turf on poured concrete', pace: 'Fast',
      blurb: 'Night by the ocean, under the string lights. A thrown ball skids before it rolls and runs a long way; the concrete kerb gives a true bank.' },
  ],
  croquet: [
    { id: 'yard', name: 'Coop\'s backyard', surface: '2 in of grass (Coop has not mowed)', pace: 'Slow',
      blurb: 'A summer afternoon on a graded lawn. The long grass drags on every ball, so hit it like you mean it. It also hides the slopes.' },
    { id: 'turf', name: 'The beach club', surface: '1/8 in turf on poured concrete', pace: 'Fast',
      blurb: 'Night by the ocean, under the string lights. Dead level and quick: a soft stroke runs the length of the lawn, so mind the boundary.' },
  ],
};

/** The court a game is played on when none is asked for. */
export const defaultCourt = game => (COURTS[game] ? COURTS[game][0].id : '');
/** A court id that exists for the game: the one asked for, or the default. */
export const cleanCourt = (game, id) => (COURTS[game] && COURTS[game].some(c => c.id === id) ? id : defaultCourt(game));
/** @returns {Court} */
export const courtOf = (game, id) => COURTS[game].find(c => c.id === cleanCourt(game, id));
