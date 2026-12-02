export interface Collaborator {
  id: number
  name: string
  email: string
  role: string
  default_hourly_rate: number
  is_active: boolean
}

export interface CreateCollaboratorInput {
  name: string
  email: string
  role: string
  default_hourly_rate: number
  is_active: boolean
}

export interface UpdateCollaboratorInput extends CreateCollaboratorInput {
  id: number
}
