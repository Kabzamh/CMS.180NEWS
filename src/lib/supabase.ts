// Authentication always uses the real, project-validated Supabase client.
import { newsroomClient } from './newsroomReal';
export default newsroomClient();
