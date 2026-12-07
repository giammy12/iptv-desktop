import { describe, expect, it } from 'vitest'
import { englishConceptsFor, genreMatch, normalizeQuery } from '../src/lib/search'

describe('ricerca intelligente', () => {
  it('normalizza accenti e punteggiatura', () => {
    expect(normalizeQuery('Zombieland — il film!')).toBe('zombieland il film')
    expect(normalizeQuery('Viaggio nel Tempo')).toBe('viaggio nel tempo')
  })

  it('riconosce i concetti in italiano e li traduce in keyword TMDB', () => {
    expect(englishConceptsFor('terremoti')).toContain('earthquake')
    expect(englishConceptsFor('zombie')).toContain('zombie')
    expect(englishConceptsFor('viaggio nel tempo')).toContain('time travel')
    expect(englishConceptsFor('pandemia')).toContain('pandemic')
    expect(englishConceptsFor('cucina romana')).toContain('food')
  })

  it('abbina i generi solo a parola intera', () => {
    expect(genreMatch('film d azione', 'Azione')).toBe(true)
    expect(genreMatch('horror', 'Horror')).toBe(true)
    expect(genreMatch('relazione', 'Azione')).toBe(false)
    expect(genreMatch('guerra mondiale', 'War')).toBe(false)
  })
})
