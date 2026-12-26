import { describe, expect, it } from 'vitest'
import { parseKittyControl } from './kitty-control'
import { supportedKeys } from './kitty-features'

const ask = (header: string, media = 'dfts'): string[] => [...supportedKeys(parseKittyControl(`a=q,i=1,${header}`), (medium) => media.includes(medium))].sort()

describe('supportedKeys (IMG-13)', () => {
  it('names the action and what is understood of the rest', () => {
    expect(ask('e=T,U=1,C=1')).toEqual(['C=1', 'U=1', 'e=T'])
    expect(ask('e=f,r=1,X=1')).toEqual(['X=1', 'e=f', 'r=1'])
    expect(ask('e=p,P=1,Q=2,H=-3,V=4,z=-1,c=3,r=2,x=1,y=2,w=3,h=4,X=5,Y=6,p=9')).toEqual(
      ['H=-3', 'P=1', 'Q=2', 'V=4', 'X=5', 'Y=6', 'c=3', 'e=p', 'h=4', 'p=9', 'r=2', 'w=3', 'x=1', 'y=2', 'z=-1'],
    )
    expect(ask('e=a,s=3,v=1,r=2,c=3,z=40')).toEqual(['c=3', 'e=a', 'r=2', 's=3', 'v=1', 'z=40'])
    expect(ask('e=c,r=1,c=2,x=1,y=2,w=3,h=4,X=5,Y=6,C=1')).toEqual(['C=1', 'X=5', 'Y=6', 'c=2', 'e=c', 'h=4', 'r=1', 'w=3', 'x=1', 'y=2'])
    expect(ask('e=d,d=Q,x=1,y=2,z=3')).toEqual(['d=Q', 'e=d', 'x=1', 'y=2', 'z=3'])
  })

  it('leaves out defaults, the frame of the question and what belongs to other actions', () => {
    expect(ask('e=t,I=0,m=1,q=1,t=d,f=32,s=0,z=0')).toEqual(['e=t'])
    expect(ask('e=t,c=5,U=1,d=a')).toEqual(['e=t'])
    expect(ask('e=d,d=a')).toEqual(['e=d'])
  })

  it('says nothing about actions that do not exist', () => {
    expect(ask('e=x,U=1')).toEqual([])
    expect(ask('e=tT')).toEqual([])
  })

  it('leaves out values that do not work', () => {
    expect(ask('e=t,f=24,o=z')).toEqual(['e=t', 'f=24', 'o=z'])
    expect(ask('e=t,f=100')).toEqual(['e=t', 'f=100'])
    expect(ask('e=t,f=100,o=z')).toEqual(['e=t', 'f=100'])
    expect(ask('e=t,f=8')).toEqual(['e=t'])
    expect(ask('e=t,o=x,s=5000,v=4096')).toEqual(['e=t', 'v=4096'])
    expect(ask('e=T,C=2,U=3')).toEqual(['e=T'])
    expect(ask('e=a,s=4')).toEqual(['e=a'])
    expect(ask('e=d,d=k')).toEqual(['e=d'])
    expect(ask('e=t,N=1')).toEqual(['e=t'])
  })

  it('IMG-11 IMG-12 names files and shared memory only while they are read', () => {
    expect(ask('e=t,t=f,S=10,O=5')).toEqual(['O=5', 'S=10', 'e=t', 't=f'])
    expect(ask('e=t,t=t')).toEqual(['e=t', 't=t'])
    expect(ask('e=t,t=s,S=10')).toEqual(['S=10', 'e=t', 't=s'])
    expect(ask('e=t,t=f,S=10,O=5', 'd')).toEqual(['e=t'])
    expect(ask('e=t,t=s', 'dft')).toEqual(['e=t'])
    expect(ask('e=t,t=ff')).toEqual(['e=t'])
  })
})
