import * as THREE from "three"
import { SURFACE_FINISHES } from "@/domain/materials/surface-material"
import type { ScrewHead } from "@/domain/plate/stock-holders"

/** A socket head cap screw's head, black oxide, with its hex socket, where it stands. */
export function screwHeadModel(head: ScrewHead): THREE.Group {
  const group = new THREE.Group()
  group.name = "Screw"
  const { metalness, roughness } = SURFACE_FINISHES.metal
  const steel = new THREE.MeshStandardMaterial({
    metalness,
    roughness,
    color: "#2b2e33",
  })
  const socket = new THREE.MeshStandardMaterial({ color: "#0d0e10" })
  const radius = head.diameter / 2
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, head.height, 32),
    steel
  )
  // Cylinders stand along Y; the bed is Z up.
  body.rotation.x = Math.PI / 2
  body.position.set(
    head.centre[0],
    head.centre[1],
    head.bottom + head.height / 2
  )
  const hex = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.47, radius * 0.47, 0.2, 6),
    socket
  )
  hex.rotation.x = Math.PI / 2
  hex.position.set(head.centre[0], head.centre[1], head.bottom + head.height)
  group.add(body, hex)
  return group
}
