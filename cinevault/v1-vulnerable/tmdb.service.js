// TMDB service for CineVault
// Todas las funciones de comunicación con TMDB API

require('dotenv').config();

const axios = require('axios');

class TMDBService {
  constructor() {
    this.apiKey = process.env.TMDB_API_KEY || 'e5d86b492f30d1b695069fefdfe9abd0';
    this.baseURL = 'https://api.themoviedb.org/3';
    this.imageBaseURL = 'https://image.tmdb.org/t/p';
    this.cache = new Map();
    this.cacheTimeout = 5 * 60 * 1000; // 5 minutos
  }

  async getPopularMovies(page = 1) {
    const cacheKey = `popular_${page}`;
    const cached = this.getFromCache(cacheKey);
    if (cached) return cached;

    try {
      const response = await axios.get(`${this.baseURL}/movie/popular`, {
        params: {
          api_key: this.apiKey,
          language: 'es-ES',
          page: page
        }
      });

      const result = response.data;
      this.setCache(cacheKey, result);

      return result;
    } catch (error) {
      console.error('Error obteniendo películas populares:', error.message);
      throw error;
    }
  }

  async searchMovies(query, page = 1) {
    const cacheKey = `search_${query}_${page}`;
    const cached = this.getFromCache(cacheKey);
    if (cached) return cached;

    try {
      const response = await axios.get(`${this.baseURL}/search/movie`, {
        params: {
          api_key: this.apiKey,
          language: 'es-ES',
          query: query,
          page: page
        }
      });

      const result = response.data;
      this.setCache(cacheKey, result);

      return result;
    } catch (error) {
      console.error('Error buscando películas:', error.message);
      throw error;
    }
  }

  async getMovieDetails(movieId) {
    const cacheKey = `movie_${movieId}`;
    const cached = this.getFromCache(cacheKey);
    if (cached) return cached;

    try {
      const response = await axios.get(`${this.baseURL}/movie/${movieId}`, {
        params: {
          api_key: this.apiKey,
          language: 'es-ES',
          append_to_response: 'credits,videos,images'
        }
      });

      const result = response.data;
      this.setCache(cacheKey, result);

      return result;
    } catch (error) {
      console.error(`Error obteniendo detalles de película ${movieId}:`, error.message);
      throw error;
    }
  }

  async getMovieImages(movieId) {
    try {
      const response = await axios.get(`${this.baseURL}/movie/${movieId}/images`, {
        params: {
          api_key: this.apiKey
        }
      });

      return response.data;
    } catch (error) {
      console.error(`Error obteniendo imágenes de película ${movieId}:`, error.message);
      throw error;
    }
  }

  getImageURL(path, size = 'w500') {
    if (!path) return null;
    return `${this.imageBaseURL}/${size}${path}`;
  }

  getFromCache(key) {
    const cached = this.cache.get(key);
    if (cached && Date.now() - cached.timestamp < this.cacheTimeout) {
      return cached.data;
    }
    this.cache.delete(key);
    return null;
  }

  setCache(key, data) {
    this.cache.set(key, {
      data: data,
      timestamp: Date.now()
    });
  }

  clearCache() {
    this.cache.clear();
  }
}

module.exports = TMDBService;