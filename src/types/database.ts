export type UserRole = 'reader' | 'uploader' | 'admin'
export type SeriesStatus = 'ongoing' | 'completed' | 'hiatus'
export type ReadingDirection = 'ltr' | 'rtl'

export interface Profile {
  id: string
  display_name: string
  email: string
  avatar_url: string | null
  role: UserRole
  created_at: string
}

export interface Series {
  id: string
  slug: string
  title: string
  synopsis: string
  author: string
  artist: string
  status: SeriesStatus
  genres: string[]
  cover_path: string | null
  reading_direction: ReadingDirection
  is_published: boolean
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface Chapter {
  id: string
  series_id: string
  chapter_number: number
  title: string
  page_count: number
  created_by: string | null
  created_at: string
}

export interface ChapterPage {
  id: string
  chapter_id: string
  page_number: number
  image_path: string
  width: number | null
  height: number | null
}

export interface ReadingProgress {
  user_id: string
  series_id: string
  chapter_id: string
  current_page: number
  completed: boolean
  updated_at: string
}

export interface Favorite {
  user_id: string
  series_id: string
  created_at: string
}
