export interface TaskLocation {
  latitude: number;
  longitude: number;
  accuracy: number;
  capturedAt: string;
  source: 'gps';
}

export interface TaskPhoto {
  dataUrl: string;
  format: string;
  capturedAt: string;
  sizeBytes: number;
}

export interface Task {
  id: string;
  userId: string;
  title: string;
  description: string;
  completed: boolean;
  createdAt: string;
  photo?: TaskPhoto;
  location?: TaskLocation;
}

export type TaskFilter = 'all' | 'pending' | 'completed';
