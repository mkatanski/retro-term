import { describe, expect, it } from 'vitest'
import { parseKittyControl } from './kitty-control'

describe('parseKittyControl (IMG-01)', () => {
  it('has the defaults of the protocol', () => {
    expect(parseKittyControl('')).toEqual({
      action: 't', quiet: 0, format: 32, medium: 'd', compression: '', more: false, image: 0, number: 0, placement: 0,
      width: 0, height: 0, x: 0, y: 0, cropWidth: 0, cropHeight: 0, size: 0, offset: 0, cols: 0, rows: 0, offsetX: 0, offsetY: 0,
      staysPut: false, z: 0, target: 'a', isVirtual: false, parent: 0, parentPlacement: 0, right: 0, down: 0, asks: '', values: new Map(),
    })
  })

  it('reads what a program sends', () => {
    expect(parseKittyControl('a=T,q=2,f=24,t=d,o=z,m=1,i=7,p=3,s=100,v=50,x=1,y=2,w=30,h=20,c=10,r=5,X=4,Y=6,C=1,z=-3')).toMatchObject({
      action: 'T', quiet: 2, format: 24, medium: 'd', compression: 'z', more: true, image: 7, placement: 3,
      width: 100, height: 50, x: 1, y: 2, cropWidth: 30, cropHeight: 20, cols: 10, rows: 5, offsetX: 4, offsetY: 6, staysPut: true, z: -3,
    })
    expect(parseKittyControl('a=d,d=I,I=5')).toMatchObject({ action: 'd', target: 'I', number: 5 })
    expect(parseKittyControl('a=p,U=1')).toMatchObject({ isVirtual: true })
    expect(parseKittyControl('a=p,P=4,Q=2,H=-3,V=5')).toMatchObject({ parent: 4, parentPlacement: 2, right: -3, down: 5 })
    expect(parseKittyControl('a=t,t=f,S=100,O=20')).toMatchObject({ medium: 'f', size: 100, offset: 20 })
    expect(parseKittyControl('a=q,e=f')).toMatchObject({ action: 'q', asks: 'f' })
  })

  it('ignores what it does not know and numbers that are none', () => {
    expect(parseKittyControl('a=T,k=9,i=abc,s=-5,v=99999999999999999999,,=,x')).toMatchObject({ action: 'T', image: 0, width: 0, height: 0 })
    expect(parseKittyControl('i=4294967295').image).toBe(4294967295)
  })
})
