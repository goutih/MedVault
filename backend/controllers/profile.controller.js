import bcrypt from 'bcryptjs'
import User from '../models/user.model.js'
import Organisation from '../models/organisation.model.js'

const s = (v) => (typeof v === 'string' ? v.trim() : '')
const fail500 = (res, err) => {
  console.error(err)
  res.status(500).json({ message: 'Something went wrong' })
}

export async function getMe(req, res) {
  const { _id, name, email, phone, jobTitle, role } = req.user
  res.json({ id: _id, name, email, phone: phone || '', jobTitle: jobTitle || '', role })
}

export async function updateMe(req, res) {
  try {
    const b = req.body
    const user = await User.findById(req.user._id)
    if (typeof b.name === 'string') {
      if (!s(b.name)) return res.status(400).json({ message: 'Name cannot be empty' })
      user.name = s(b.name)
    }
    if (typeof b.phone === 'string') user.phone = s(b.phone)
    if (typeof b.jobTitle === 'string') user.jobTitle = s(b.jobTitle)
    await user.save()
    res.json({ message: 'Saved' })
  } catch (err) {
    fail500(res, err)
  }
}

export async function changePassword(req, res) {
  try {
    const { currentPassword, newPassword } = req.body
    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
      return res.status(400).json({ message: 'Current and new password are required' })
    }
    if (newPassword.length < 8) {
      return res.status(400).json({ message: 'New password must be at least 8 characters' })
    }
    if (newPassword === currentPassword) {
      return res.status(400).json({ message: 'Choose a password you have not used just now' })
    }

    // requireAuth strips the hash, so load the full user here
    const user = await User.findById(req.user._id)
    if (!(await bcrypt.compare(currentPassword, user.password))) {
      return res.status(400).json({ message: 'Current password is incorrect' })
    }
    user.password = await bcrypt.hash(newPassword, 10)
    await user.save()
    res.json({ message: 'Password changed' })
  } catch (err) {
    fail500(res, err)
  }
}

// Admin only: contact details of the organisation
export async function updateOrganisation(req, res) {
  try {
    const b = req.body
    const org = await Organisation.findById(req.user.organisation)
    if (!org) return res.status(404).json({ message: 'Organisation not found' })

    if (typeof b.email === 'string' && s(b.email)) {
      if (!/^\S+@\S+\.\S+$/.test(s(b.email))) return res.status(400).json({ message: 'Email is not valid' })
      org.email = s(b.email).toLowerCase()
    }
    if (typeof b.phone === 'string' && s(b.phone)) org.phone = s(b.phone)
    if (typeof b.street === 'string' && s(b.street)) org.set('address.street', s(b.street))
    if (typeof b.state === 'string' && s(b.state)) org.set('address.state', s(b.state))
    if (typeof b.lga === 'string' && s(b.lga)) org.set('address.lga', s(b.lga))
    if (org.type === 'hospital' && typeof b.website === 'string') org.website = s(b.website)

    await org.save()
    res.json({ message: 'Saved' })
  } catch (err) {
    fail500(res, err)
  }
}