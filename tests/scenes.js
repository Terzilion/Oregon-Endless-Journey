async function inspectScenes() {
  const { World } = await import('/src/world.ts'),
    { Drive, newTrip } = await import('/src/drive.ts'),
    { lighting } = await import('/src/lighting.ts'),
    { presets } = await import('/src/save.ts')
  let car = new Drive(newTrip(1970, 16, 5))
  // Use the same inexpensive profile for stills. The final series exercises every
  // graphics preset plus the maximum distance independently of the stills.
  const regular = { ...presets[0], detail: 2, scale: 1, adaptive: false, reflections: 2 }
  const world = new World(document.querySelector('canvas'), car.route, regular)
  const eye = world.camera.clone()
  eye.rotation.set(-0.085, 0, 0, 'YXZ')
  return async (seed, s, x, h, yaw, pitch, time, weather, q = -1) => {
    if (car.route.seed !== seed) car = new Drive(newTrip(seed, time, weather))
    const r = car.route,
      trip = car.p
    Object.assign(trip, newTrip(seed, time, weather))
    trip.s = s
    car.heading = r.slope(s)
    const profile = q === 4 ? { ...presets[0], range: 5000 / (0.94 * 144) } : q === -1 ? regular : presets[q]
    // An omitted pitch selects the vehicle orbit. Otherwise x and h give the
    // position in metres relative to the centreline at this station.
    world.chase = pitch == null
    world.chaseYaw = x
    world.chasePitch = h
    world.fly = world.chase
      ? null
      : { x: r.x(s) + x, y: r.y(s) + h, s, yaw: yaw ?? -Math.atan(r.slope(s)), pitch: pitch }
    world.configure(r, profile)
    world.resize()
    const count = world.q.range + (world.fly ? world.q.range : 2) + 1
    let finished = false
    for (let i = 0; i < 1800; i++) {
      if (
        world.stream(s) &&
        world.pending.size === 0 &&
        world.active.size === count &&
        world.ranges.size === 6
      ) {
        finished = true
        break
      }
      await new Promise((resolve) => setTimeout(resolve, 16))
    }
    if (!finished) throw Error('stream stalled')
    if (weather === 2) {
      trip.wet = 1
      trip.rain = 0.88
      trip.cloud = 0.93
      trip.v = 17
    }
    lighting(car, world.origin, 0.016, true, s)
    world.render(trip.s, trip.u, car.heading, car.bank, eye, 0.016, car)
    const gl = world.renderer.getContext()
    gl.finish()
    if (world.active.size !== count) throw Error('Unexpected chunk count')
    for (const chunk of world.active.values()) {
      if (!chunk.grid || chunk.density !== profile.density) throw Error('Missing or stale surface')
    }
    return [
      seed,
      s,
      world.active.size,
      world.origin,
      world.renderer.info.render.calls,
      world.renderer.info.memory.geometries,
      Math.round(performance.memory.usedJSHeapSize / 1048576),
      gl.getError(),
    ]
  }
}
